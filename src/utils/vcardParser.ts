// vCard (.vcf) contact import — a universal fallback for phones/browsers where the
// native Web Contacts API (mobileContactPicker.ts) isn't available (Samsung Internet,
// Firefox, iOS Safari, desktop browsers, ...). Every phone's Contacts app can export
// selected contacts (or all contacts) as a .vcf file via its native "Share" sheet, and
// uploading that file is a plain <input type="file">, which every browser supports.
import { checkTable, failed, type ContactCheck } from './contactRows';

interface VCardEntry {
	name: string;
	phones: string[];
	email: string;
}

// vCard spec: a line starting with a single space or tab continues the previous line.
function unfoldVCardLines(text: string): string[] {
	const rawLines = text.split(/\r\n|\r|\n/);
	const lines: string[] = [];
	for (const line of rawLines) {
		if ((line.startsWith(' ') || line.startsWith('\t')) && lines.length > 0) {
			lines[lines.length - 1] += line.slice(1);
		} else {
			lines.push(line);
		}
	}
	return lines;
}

function decodeQuotedPrintable(value: string): string {
	// The codes are bytes of UTF-8 text, so names with special letters need decoding as a whole.
	const bytes: number[] = [];
	for (let i = 0; i < value.length; i++) {
		const hex = value[i] === '=' ? value.slice(i + 1, i + 3) : '';
		if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
			bytes.push(parseInt(hex, 16));
			i += 2;
		} else bytes.push(...new TextEncoder().encode(value[i]));
	}
	return new TextDecoder().decode(new Uint8Array(bytes));
}

function parseVCardText(text: string): VCardEntry[] {
	const lines = unfoldVCardLines(text);
	const entries: VCardEntry[] = [];
	let current: VCardEntry | null = null;

	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line) continue;

		if (/^BEGIN:VCARD$/i.test(line)) {
			current = { name: '', phones: [], email: '' };
			continue;
		}
		if (/^END:VCARD$/i.test(line)) {
			if (current) entries.push(current);
			current = null;
			continue;
		}
		if (!current) continue;

		const colonIndex = line.indexOf(':');
		if (colonIndex === -1) continue;
		const propPart = line.slice(0, colonIndex);
		let value = line.slice(colonIndex + 1);
		const [propName, ...params] = propPart.split(';');
		const prop = propName.toUpperCase();

		if (params.some((p) => /^ENCODING=QUOTED-PRINTABLE$/i.test(p))) {
			value = decodeQuotedPrintable(value);
		}

		if (prop === 'FN' && !current.name) {
			current.name = value.trim();
		} else if (prop === 'N' && !current.name) {
			// N:Family;Given;Middle;Prefix;Suffix
			const parts = value.split(';').map((p) => p.trim()).filter(Boolean);
			current.name = parts.reverse().join(' ').trim();
		} else if (prop === 'TEL') {
			const tel = value.trim().replace(/^tel:/i, '');
			if (tel) current.phones.push(tel);
		} else if (prop === 'EMAIL' && !current.email) {
			current.email = value.trim();
		}
	}

	return entries;
}

/** One row per contact with its first number; a person with several numbers is still one person. A contact without a number is shown as such. */
export async function parseVCardFile(file: File): Promise<ContactCheck> {
	try {
		const entries = parseVCardText(await file.text());
		if (entries.length === 0) return failed('empty');
		return checkTable([['name', 'phone', 'email'], ...entries.map((e) => [e.name, e.phones[0] ?? '', e.email])]);
	} catch {
		return failed('unreadable');
	}
}
