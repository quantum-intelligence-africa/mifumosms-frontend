// Kept apart from contactPicker.ts so a page can ask "is it supported?" without loading the phone numbering data.

// Check if Contact Picker API is supported
export const isContactPickerSupported = (): boolean => {
	if (typeof navigator === "undefined") return false;

	// @ts-ignore - Contact Picker API is not in TypeScript definitions yet
	return "contacts" in navigator && typeof navigator.contacts?.select === "function";
};

// Get user-friendly support message
export const getContactPickerSupportMessage = (): string => {
	if (isContactPickerSupported()) {
		return "Tap to select multiple contacts from your phone";
	}

	const userAgent = navigator.userAgent.toLowerCase();
	if (userAgent.includes("iphone") || userAgent.includes("ipad")) {
		return "Not supported on iOS Safari. Export contacts as a vCard (.vcf) and upload it instead.";
	}
	if (userAgent.includes("android")) {
		return "Not supported on this browser. Try Chrome/Edge on Android, or export contacts as a vCard (.vcf) and upload it instead.";
	}

	return "Not supported on this device. Export contacts as a vCard (.vcf) and upload it instead.";
};
