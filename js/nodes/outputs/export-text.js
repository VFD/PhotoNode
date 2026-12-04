/**
 * Text export node: receives a text and offers a button that saves it as a .txt file.
 * The file name (without extension) is a text parameter.
 * Requires the "text" port type in registry.js.
 */
(function () {
	'use strict';

	const DEFAULT_NAME = 'export';
	const MAX_NAME_LENGTH = 100;

	// Turn the free-text parameter into a safe file name (extension added by the caller).
	function buildFileName(raw) {
		let name = String(raw == null ? '' : raw)
			// Control characters and characters forbidden in file names or paths
			.replace(/[\u0000-\u001F\u007F\\/:*?"<>|]/g, '_')
			// A typed extension is dropped: the real one is always .txt
			.replace(/\.txt$/i, '')
			// Windows rejects leading/trailing dots and spaces
			.replace(/^[.\s]+|[.\s]+$/g, '')
			.slice(0, MAX_NAME_LENGTH)
			.replace(/[.\s]+$/g, '');
		return name || DEFAULT_NAME;
	}

	// Download a text as a UTF-8 .txt file
	function downloadText(text, params) {
		const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = buildFileName(params && params.filename) + '.txt';
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	NodeRegistry.register({
		type: 'export-text',
		label: 'Export Text',
		category: 'output',
		inputs: ['text'],
		outputs: [],
		params: {
			filename: { kind: 'text', label: 'File name', default: DEFAULT_NAME, maxLength: MAX_NAME_LENGTH }
		},
		actions: [
			{ label: 'Save .txt', run: downloadText }
		],
		// The text goes through unchanged, so the editor can show its summary
		process: function (inputs) {
			return inputs[0];
		}
	});
})();
// [EOF]
