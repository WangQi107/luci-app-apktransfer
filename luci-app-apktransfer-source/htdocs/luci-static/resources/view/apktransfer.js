'use strict';
'require view';
'require fs';
'require request';
'require rpc';
'require ui';

function parsePackages(output) {
	var rows = [];

	(output || '').split('\n').forEach(function(line) {
		var fields = line.split('\t');

		if (fields.length === 4) {
			var date = new Date(parseInt(fields[1], 10) * 1000);
			rows.push({
				name: fields[0],
				mtime: isNaN(date.getTime()) ? fields[1] : date.toLocaleString(),
				mode: fields[2],
				size: fields[3]
			});
		}
	});

	return rows;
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

function packageTable(rows, forceNonRepository, extraArgs) {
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

				ui.showModal(_('Installing package…'), [ E('p', {}, _('Running apk add for %s').format(pkg.name)) ]);
				fs.exec('/usr/libexec/apktransfer', params, { timeout: 0 }).then(function(res) {
					ui.hideModal();
					ui.showModal(res.code === 0 ? _('Installation finished') : _('Installation failed'), [
						E('pre', { 'style': 'white-space:pre-wrap;max-height:60vh;overflow:auto' }, res.stdout || res.stderr || _('No command output')),
						E('div', { 'class': 'right' }, E('button', { 'class': 'btn', 'click': function() { ui.hideModal(); location.reload(); } }, _('Close')))
					]);
				}).catch(function(err) {
					ui.hideModal();
					ui.addNotification(null, E('p', {}, err.message));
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
		return fs.exec('/usr/libexec/apktransfer', [ 'list' ]);
	},

	render: function(result) {
		var rows = result && result.code === 0 ? parsePackages(result.stdout) : [];
		var forceNonRepository = E('input', { 'type': 'checkbox' });
		var extraArgs = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'id': 'apktransfer-extra-args',
			'placeholder': '--simulate --no-cache'
		});
		var fileInput = E('input', {
			'type': 'file',
			'accept': '.apk,application/vnd.alpine.apk',
			'style': 'display:none',
			'change': function(ev) {
				var file = ev.target.files && ev.target.files[0];
				ev.target.value = '';

				if (!file)
					return;

				if (!/^[A-Za-z0-9_.+-]+\.apk$/i.test(file.name) || file.name.indexOf('..') !== -1) {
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

				var progress = E('div', { 'class': 'cbi-progressbar', 'title': '0%' }, E('div', { 'style': 'width:0%' }));
				ui.showModal(_('正在上传…'), [ progress, E('p', {}, file.name) ]);

				request.post(L.env.cgi_base + '/cgi-upload', data, {
					progress: function(ev) {
						var percent = ev.total ? (ev.loaded / ev.total * 100) : 0;
						progress.title = '%.1f%%'.format(percent);
						progress.firstElementChild.style.width = '%.1f%%'.format(percent);
					}
				}).then(function(res) {
					var reply = res.json();

					if (reply && reply.failure)
						throw new Error(reply.message || _('上传失败'));

					ui.hideModal();
					location.reload();
				}).catch(function(err) {
					ui.hideModal();
					ui.addNotification(null, E('p', {}, _('上传失败：%s').format(err.message)));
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
							E('div', { 'class': 'cbi-value-description' }, _('选择 .apk 文件后会立即上传到 /tmp/upload。'))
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

		if (result && result.code !== 0)
			node.appendChild(E('p', { 'class': 'alert-message' }, result.stderr || _('无法读取上传目录')));

		node.appendChild(packageTable(rows, forceNonRepository, extraArgs));
		return node;
	}
});
