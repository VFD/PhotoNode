// js/nodes/transforms/textEdit.js - transform box: receives a text, lets the user edit it in a popup
// (Edit button, Save / Cancel) and outputs the edited text.
// Requires the 'textarea' param kind (registry.js, engine.js, editor.js).
(function () {
	'use strict';

	NodeRegistry.register({
		type: 'text-edit',
		label: 'Edit text',
		category: 'transform',
		inputs: ['text'],
		outputs: ['text'],
		params: {
			// Text typed by the user in the popup. Empty = not edited: the received text goes through.
			edit: { kind: 'textarea', label: 'Text', maxLength: 20000, default: '' }
		},
		process(inputs, params) {
			const received = inputs[0];
			// The edited text wins over the received one
			const text = params.edit !== '' ? params.edit : received;
			// Nothing received and nothing typed: no output at all
			return typeof text === 'string' && text !== '' ? text : null;
		}
	});
})();
// [EOF]
