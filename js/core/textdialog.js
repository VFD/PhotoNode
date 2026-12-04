
// js/core/textdialog.js - modal popup that edits a multi-line text with Save / Cancel.
// Uses the native <dialog> element: focus is trapped inside, Esc cancels, the page behind is inert.
// Only textContent and .value are used (never innerHTML), so the edited text can never run as markup.
// Styles are set through element.style, so no <style> element is injected.
const TextDialog = (function () {
	'use strict';

	let current = null; // the dialog being displayed (only one at a time)

	// Create an element, with an optional text content
	function make(tag, text) {
		const el = document.createElement(tag);
		if (text) el.textContent = text;
		return el;
	}

	/**
	 * Open the editor.
	 * title: heading of the popup
	 * text: initial content
	 * maxLength: maximum number of characters accepted
	 * onSave(value): called ONLY when the user clicks Save (Cancel and Esc call nothing)
	 */
	function open({ title, text, maxLength, onSave }) {
		if (current) return;

		const dialog = make('dialog');
		dialog.setAttribute('aria-label', title);
		dialog.style.width = 'min(640px, 90vw)';
		dialog.style.padding = '12px';

		const heading = make('h3', title);
		heading.style.margin = '0 0 8px';
		heading.style.fontSize = '14px';

		const area = make('textarea');
		area.value = text;
		area.maxLength = maxLength; // the browser stops the typing; the param schema stays the real guard
		area.spellcheck = false;
		area.style.width = '100%';
		area.style.height = '50vh';
		area.style.boxSizing = 'border-box';
		area.style.fontFamily = 'monospace';
		area.style.fontSize = '13px';

		const counter = make('div');
		counter.style.fontSize = '11px';
		counter.style.margin = '4px 0 8px';
		const showCount = () => { counter.textContent = area.value.length + ' / ' + maxLength; };
		area.addEventListener('input', showCount);
		showCount();

		const buttons = make('div');
		buttons.style.display = 'flex';
		buttons.style.justifyContent = 'flex-end';
		buttons.style.gap = '8px';

		const cancelBtn = make('button', 'Cancel');
		cancelBtn.type = 'button';
		const saveBtn = make('button', 'Save');
		saveBtn.type = 'button';
		buttons.appendChild(cancelBtn);
		buttons.appendChild(saveBtn);

		dialog.appendChild(heading);
		dialog.appendChild(area);
		dialog.appendChild(counter);
		dialog.appendChild(buttons);

		// Cleanup happens on every way of closing (Save, Cancel, Esc)
		dialog.addEventListener('close', () => {
			dialog.remove();
			current = null;
		});
		cancelBtn.addEventListener('click', () => dialog.close());
		saveBtn.addEventListener('click', () => {
			const value = area.value;
			dialog.close(); // close first: the popup is cleaned even if onSave throws
			onSave(value);
		});

		current = dialog;
		document.body.appendChild(dialog);
		dialog.showModal();
		area.focus();
	}

	return { open };
})();
// [EOF]
