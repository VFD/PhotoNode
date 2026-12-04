// Group Input: the entry point of a group. It exists only inside a group
// (the engine creates it with the group). Its image is injected by the engine,
// so "process" is never called for it.
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'GroupInput',
    label: 'Group Input',
    category: 'groups',
    role: 'group-input',
    inputs: [],
    outputs: ['image'],
    process: function () {
      return null; // unused: the engine returns the image received by the group
    }
  });
})();
// [EOF]