
// Group Nodes: a box that contains its own graph (one image in, one image out).
// The engine gives each group box a child engine and computes it through Group Input / Group Output.
// The "Edit" button comes with the editor navigation (next step).
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'group',
    label: 'Group Nodes',
    category: 'groups',
    subgraph: true,
    inputs: ['image'],
    outputs: ['image'],
    // The engine computes the inner graph itself: this must never be reached
    process: function () {
      throw new Error('A group is computed by the engine');
    }
  });
})();
// [EOF]
