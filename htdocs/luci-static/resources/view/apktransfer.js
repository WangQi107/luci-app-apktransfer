'use strict';
'require view';
'require fs';
'require request';
'require rpc';
'require ui';

function parsePackages(entries) {
	return (entries || []).filter(function(entry) {
		return entry.type === 'file' && /\.apk$/i.test(entry.name);
	}).map(function(entry) {
		var date = new Date(entry.mtime * 1000);
		return {
			name: entry.name,
			mtime: isNaN(date.getTime()) ? '' : date.toLocaleString(),
			mode: (entry.mode & 511).toString(8).padStart(3, '0'),
			size: entry.size
		};
	});
}

function parseInstallArgs(input) {
	var args = [], token = '', quote = null, escaped = false, started = false;

	for (var i = 0; i < input.length; i++) {
		var ch = input.charAt(i);

		if (escaped) {
			token += ch;
			escaped = false;
			started = true;
		}
		else if (ch === '\\') {
			escaped = true;
			started = true;
		}
		else if (quote) {
			if (ch === quote)
				quote = null;
			else
				token += ch;
		}
		else if (ch === '"' || ch === "'") {
			quote = ch;
			started = true;
		}
		else if (/\s/.test(ch)) {
			if (started) {
				args.push(token);
				token = '';
				started = false;
			}
		}
		else {
			token += ch;
			started = true;
		}
	}

	if (quote)
		throw new Error(_('安装参数中的引号没有闭合'));

	if (escaped)
		token += '\\';

	if (started)
		args.push(token);

	return args;
}

function showInstallResult(panel, title, output, failed, running) {
	while (panel.firstChild)
		panel.removeChild(panel.firstChild);

	panel.style.display = 'block';
	panel.style.color = failed ? '#b00020' : '#176b2c';
	panel.style.border = '1px solid ' + (failed ? '#d99' : '#9c9');
	panel.style.background = failed ? '#fff4f4' : '#f2fff4';
	panel.style.padding = '0.75em 1em';
	panel.style.marginTop = '0.75em';
	panel.appendChild(E('strong', {}, title));

	if (output)
		panel.appendChild(E('pre', { 'style': 'white-space:pre-wrap;overflow-wrap:anywhere;margin:.5em 0 0' }, output));

	if (running)
		panel.setAttribute('aria-live', 'polite');
}

function packageTable(rows, forceNonRepository, extraArgs, resultPanel) {
	var body = E('tbody', {}, []);

	rows.forEach(function(pkg) {
		var install = E('button', {
			'class': 'btn cbi-button cbi-button-action',
			'click': function() {
				if (!confirm(_('Install %s? Package installation runs as root.').format(pkg.name)))
					return;

				var params;
				try {
					params = [ 'install', pkg.name ];
					if (forceNonRepository.checked)
						params.push('--force-non-repository');
					params = params.concat(parseInstallArgs(extraArgs.value));
				}
				catch (err) {
					return ui.addNotification(null, E('p', {}, err.message));
				}

				showInstallResult(resultPanel, _('正在安装 %s…').format(pkg.name), _('正在以 root 身份运行 apk add，请稍候。'), false, true);
				fs.exec('/usr/libexec/apktransfer', params).then(function(res) {
					var failed = res.code !== 0;
					var output = [ res.stdout, res.stderr ].filter(Boolean).join('\n') || _('No command output');
					showInstallResult(resultPanel,
						failed ? _('安装失败（退出码 %d）').format(res.code) : _('安装完成'),
						output, failed, false);
				}).catch(function(err) {
					showInstallResult(resultPanel, _('安装失败'), err.message, true, false);
				});
			}
		}, _('安装'));

		var remove = E('button', {
			'class': 'btn cbi-button cbi-button-remove',
			'click': function() {
				if (!confirm(_('Delete uploaded file %s?').format(pkg.name)))
					return;

				fs.exec('/usr/libexec/apktransfer', [ 'remove', pkg.name ]).then(function(res) {
					if (res.code !== 0)
						return ui.addNotification(null, E('p', {}, res.stderr || _('Delete failed')));

					location.reload();
				});
			}
		}, _('删除'));

		body.appendChild(E('tr', {}, [
			E('td', {}, pkg.name),
			E('td', {}, pkg.mtime),
			E('td', {}, pkg.mode),
			E('td', {}, pkg.size),
			E('td', {}, remove),
			E('td', {}, install)
		]));
	});

	if (!rows.length)
		body.appendChild(E('tr', {}, E('td', { 'colspan': '6', 'class': 'td' }, _('No APK packages uploaded'))));

	return E('table', { 'class': 'table cbi-section-table' }, [
		E('thead', {}, E('tr', {}, [
			E('th', {}, _('文件名')),
			E('th', {}, _('修改时间')),
			E('th', {}, _('权限')),
			E('th', {}, _('大小（字节）')),
			E('th', {}, _('移除')),
			E('th', {}, _('安装'))
		])), body
	]);
}

return view.extend({
	load: function() {
		return fs.list('/tmp/upload').catch(function() { return []; });
	},

	render: function(entries) {
		var rows = parsePackages(entries);
		var resultPanel = E('div', { 'style': 'display:none' });
		var forceNonRepository = E('input', { 'type': 'checkbox' });
		var extraArgs = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'id': 'apktransfer-extra-args',
			'placeholder': '--simulate --no-cache'
		});
		var uploadProgress = E('div', { 'style': 'display:none;margin-top:.75em;max-width:32rem' });
		var uploadBar = E('div', { 'class': 'cbi-progressbar', 'title': '0%' }, E('div', { 'style': 'width:0%' }));
		var uploadStatus = E('div', { 'class': 'cbi-value-description', 'style': 'margin-top:.35em' });
		uploadProgress.appendChild(uploadBar);
		uploadProgress.appendChild(uploadStatus);
		var fileInput = E('input', {
			'type': 'file',
			'accept': '.apk,application/vnd.alpine.apk',
			'style': 'display:none',
			'change': function(ev) {
				var file = ev.target.files && ev.target.files[0];
				ev.target.value = '';

				if (!file)
					return;

				if (!/^[A-Za-z0-9_.+~-]+\.apk$/i.test(file.name) || file.name.indexOf('..') !== -1) {
					ui.addNotification(null, E('p', {}, _('文件名无效，请选择名称只包含字母、数字、点、下划线、加号或连字符的 .apk 文件。')));
					return;
				}

				if (rows.some(function(pkg) { return pkg.name === file.name; }) &&
				    !confirm(_('覆盖已上传的文件 %s？').format(file.name)))
					return;

				var data = new FormData();
				data.append('sessionid', rpc.getSessionID());
				data.append('filename', '/tmp/upload/' + file.name);
				data.append('filedata', file);

				uploadProgress.style.display = 'block';
				uploadBar.title = '0%';
				uploadBar.firstElementChild.style.width = '0%';
				uploadBar.firstElementChild.style.backgroundColor = '';
				uploadStatus.style.color = '';
				uploadStatus.textContent = _('正在上传：%s').format(file.name);

				request.post(L.env.cgi_base + '/cgi-upload', data, {
					progress: function(ev) {
						var percent = ev.total ? (ev.loaded / ev.total * 100) : 0;
						uploadBar.title = '%.1f%%'.format(percent);
						uploadBar.firstElementChild.style.width = '%.1f%%'.format(percent);
					}
				}).then(function(res) {
					var reply = res.json();

					if (reply && reply.failure)
						throw new Error(reply.message || _('上传失败'));

					uploadBar.title = '100%';
					uploadBar.firstElementChild.style.width = '100%';
					uploadStatus.textContent = _('上传完成，正在刷新列表…');
					window.setTimeout(function() { location.reload(); }, 700);
				}).catch(function(err) {
					uploadBar.firstElementChild.style.backgroundColor = '#c00';
					uploadStatus.style.color = '#b00020';
					uploadStatus.textContent = _('上传失败：%s').format(err.message);
				});
			}
		});

		var uploadButton = E('button', {
			'class': 'btn cbi-button-action important',
			'click': function(ev) {
				ev.preventDefault();
				fileInput.click();
			}
		}, _('选择 APK 文件并上传'));

		var node = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, _('APK 文件传输')),
			E('p', { 'class': 'cbi-map-descr' }, _('上传 APK 包到 /tmp/upload，随后可在列表中删除或安装。仅上传你信任来源的软件包。')),
			E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'cbi-section-node' }, [
					E('div', { 'class': 'cbi-value' }, [
						E('label', { 'class': 'cbi-value-title' }, _('APK 包')),
						E('div', { 'class': 'cbi-value-field' }, [
							uploadButton,
							fileInput,
							E('div', { 'class': 'cbi-value-description' }, _('选择 .apk 文件后会立即上传到 /tmp/upload。')),
							uploadProgress
						])
					])
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('安装参数')),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, _('本地包选项')),
					E('div', { 'class': 'cbi-value-field' }, [
						E('label', { 'style': 'display:inline-flex;align-items:center;gap:.5em' }, [
							forceNonRepository,
							E('span', {}, _('使用 --force-non-repository'))
						]),
						E('div', { 'class': 'cbi-value-description' }, _('默认不勾选；勾选后才向 apk add 传入此参数。'))
					])
				]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': 'apktransfer-extra-args' }, _('自定义安装参数')),
					E('div', { 'class': 'cbi-value-field' }, [
						extraArgs,
						E('div', { 'class': 'cbi-value-description' }, _('填写传给 apk add 的额外参数；以空格分隔，可用单引号或双引号包住含空格的值。'))
					])
				])
			]),
			E('h3', {}, _('已上传的 APK 包')),
			E('p', {}, _('APK 由 apk 安装；安装程序可能执行软件包脚本，请确认包来源可信。')),
			E('button', {
				'class': 'btn',
				'click': function() { location.reload(); }
			}, _('刷新列表'))
		]);

		node.appendChild(resultPanel);
		node.appendChild(packageTable(rows, forceNonRepository, extraArgs, resultPanel));
		return node;
	}
});
