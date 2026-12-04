
// Text node: a single line of text (25 characters at most) that feeds "text" ports.
// The limit and the cleaning of control characters are enforced by Engine.coerceParam.
(function () {
    'use strict';

    NodeRegistry.register({
        type: 'text',
        label: 'Text',
        category: 'inputs',
        inputs: [],
        // Port names are port types in this project: one "text" port
        outputs: ['text'],
        params: {
            value: {
                kind: 'text',
                label: 'Text',
                default: 'Hello World!',
                maxLength: 25,
                // This node is a source: its parameter must not get an input port
                linkable: false
            }
        },
        // A value box returns the plain value
        process: function (inputs, p) {
            return p.value;
        }
    });
})();
// [EOF]
