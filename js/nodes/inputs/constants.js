/**
 * Constants node: generates a constant number that can feed any numeric parameter.
 * The output type is "number", so it only connects to number or range parameters.
 */
(function () {
  'use strict';

  // Display text of each option -> value. The select options are plain strings
  // (the registry and the engine compare them with includes()), so the
  // readable text itself is the stored value.
  const CONSTANTS = {
    'π (Pi)': Math.PI,
    'e (Euler)': Math.E,
    '√2': Math.SQRT2,
    '√½': Math.SQRT1_2,
    'ln(2)': Math.LN2,
    'ln(10)': Math.LN10,
    'log₂(e)': Math.LOG2E,
    'log₁₀(e)': Math.LOG10E,
	'τ (Tau)': 2 * Math.PI,
    '√3': Math.sqrt(3),
    'φ (golden number)': (1 + Math.sqrt(5)) / 2,
	// photo
	'(4/3)': 4/3,
	'(3/2)': 3/2,
	'(1/1)': 1,
	'(16/9)': 16/9,
    // SI
	'Speed of light':    299792458,          // c — m/s, exact
	'Planck':            6.62607015e-34,     // h — J·s, exact
	'Elementary charge': 1.602176634e-19,    // e — C, exact
	'Boltzmann':         1.380649e-23,       // k — J/K, exact
	'Avogadro':          6.02214076e23,      // Nₐ — mol⁻¹, exact
	'Cesium frequency':  9192631770,         // ΔνCs — Hz, exact
	'Luminous Efficacy': 683,                // Kcd — lm/W, exact
    'Hyperfine transition frequency of Cs-133': 9192631770, // Hz
    'Standard gravity': 9.80665,                           // g₀ — m/s²
    'Standard atmosphere': 101325,                          // atm — Pa
    // Physic
    'Gravitational constant': 6.67430e-11, // G — m³·kg⁻¹·s⁻²
    'Electron mass': 9.1093837139e-31,     // mₑ — kg
    'Proton mass': 1.67262192595e-27,      // mₚ — kg
    'Neutron mass': 1.67492750056e-27,     // mₙ — kg
    'Vacuum permeability': 1.25663706127e-6, // μ₀ — H/m, approx.
    'Vacuum permittivity': 8.8541878188e-12, // ε₀ — F/m, approx.
  };

  const DEFAULT_KEY = 'π (Pi)';

  NodeRegistry.register({
    type: 'constants',
    label: 'Constants',
    category: 'inputs',
    inputs: [],
    outputs: ['number'],
    params: {
      constant: {
        kind: 'select',
        label: 'Constant',
        default: DEFAULT_KEY,
        options: Object.keys(CONSTANTS),
        linkable: false
      }
    },
    process: function (inputs, p) {
      // Fall back to Pi if the stored key is unknown
      return Object.prototype.hasOwnProperty.call(CONSTANTS, p.constant)
        ? CONSTANTS[p.constant]
        : CONSTANTS[DEFAULT_KEY];
    }
  });
})();
// [EOF]