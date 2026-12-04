// js/nodes/transforms/textEdit.js - transform box: receives a text, lets the user edit it in a popup
// (Edit button, Save / Cancel) and outputs the edited text.
// The "On run" option decides what happens when the input text is evaluated (Play):
// keep the text saved from the popup, or overwrite it with the received text.
// Requires the 'textarea' param kind (registry.js, engine.js, editor.js).
(function () {
	'use strict';

	const KEEP = 'Keep edit';
	const OVERWRITE = 'Overwrite';

	NodeRegistry.register({
		type: 'text-edit',
		label: 'Edit text',
		category: 'transform',
		inputs: ['text'],
		outputs: ['text'],
		params: {
			// Text saved from the popup. Empty = nothing saved yet: the received text goes through.
			edit: { kind: 'textarea', label: 'Text', maxLength: 20000, default: '' },
			// What a run does with the received text when an edit already exists
			onRun: { kind: 'select', label: 'On run', options: [KEEP, OVERWRITE], default: KEEP }
		},
		process(inputs, params) {
			const received = inputs[0];
			// Overwrite: the input always wins. Keep: the saved edit wins when there is one.
			const text = params.onRun === OVERWRITE || params.edit === '' ? received : params.edit;
			// Nothing received and nothing typed: no output at all
			return typeof text === 'string' && text !== '' ? text : null;
		}
	});
})();
// [EOF]
