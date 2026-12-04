// Group Output: the exit point of a group. It exists only inside a group.
// It has no output port: the engine reads its result directly.
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'GroupOutput',
    label: 'Group Output',
    category: 'groups',
    role: 'group-output',
    inputs: ['image'],
    outputs: [],
    process: function (inputs) {
      return inputs[0]; // pass the received image through
    }
  });
})();
// [EOF]