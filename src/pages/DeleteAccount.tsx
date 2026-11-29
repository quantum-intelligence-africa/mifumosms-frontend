import { SitePage } from "@/website/Layout";
import { Button } from "@/components/ui/button";
import { useEffect } from "react";

const SUPPORT_EMAIL = "communications@quantumintelligence.co.tz";
const SUPPORT_PHONE = "+255 614 459 923";

const DeleteAccount = () => {
  // Force light theme on marketing/legal surfaces (same as Privacy/Terms)
  useEffect(() => {
    document.documentElement.classList.remove("dark");
    document.body.classList.remove("dark");
    document.documentElement.setAttribute("data-theme", "light");
  }, []);

  const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    "Delete my SENDA account"
  )}&body=${encodeURIComponent(
    "Please delete my SENDA account and associated data.\n\n" +
      "Account email: \n" +
      "Account phone number: \n\n" +
      "I confirm that I am the owner of this account."
  )}`;

  return (
    <SitePage title="Delete Your Account — SENDA">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16">
        <div className="text-center mb-8 sm:mb-12">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-black mb-4">
            Delete Your Account
          </h1>
          <p className="text-gray-700 text-base sm:text-lg">
            How to request deletion of your SENDA account and associated data
          </p>
        </div>

        <div className="max-w-3xl mx-auto p-6 sm:p-8 lg:p-10 text-black">
          <p className="text-gray-800 text-lg mb-6 leading-relaxed">
            SENDA (operated by Quantum Intelligence) lets you request deletion of
            your account and the personal data associated with it at any time.
            This page explains how to make the request and what happens to your
            data.
          </p>

          <h2 className="text-2xl font-bold text-black mb-4">
            How to request deletion
          </h2>
          <p className="text-gray-800 text-lg mb-4 leading-relaxed">
            Send us a deletion request using the email address linked to your
            SENDA account. Include your account email and phone number so we can
            verify that you own the account.
          </p>
          <ul className="text-gray-800 text-lg mb-6 space-y-2 list-disc pl-6">
            <li>
              <strong className="text-black">Email:</strong>{" "}
              <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>
            </li>
            <li>
              <strong className="text-black">Phone / WhatsApp:</strong>{" "}
              {SUPPORT_PHONE}
            </li>
            <li>
              <strong className="text-black">Subject line:</strong> “Delete my
              SENDA account”
            </li>
          </ul>

          <div className="mb-10">
            <a href={mailto}>
              <Button className="bg-[#2563EB] hover:bg-[#1d4fd7] text-white px-6 py-3 text-lg">
                Request account deletion
              </Button>
            </a>
          </div>

          <h2 className="text-2xl font-bold text-black mb-4">
            What data is deleted
          </h2>
          <p className="text-gray-800 text-lg mb-3 leading-relaxed">
            When your request is verified and processed, we permanently delete
            the personal data tied to your account, including:
          </p>
          <ul className="text-gray-800 text-lg mb-6 space-y-2 list-disc pl-6">
            <li>Your profile information (name, email address, phone number)</li>
            <li>Contacts you imported or saved in the app</li>
            <li>Your messages, conversations, and sender names</li>
            <li>Voice notes and call recordings</li>
            <li>Campaigns, templates, and related content you created</li>
          </ul>

          <h2 className="text-2xl font-bold text-black mb-4">
            What we may keep, and for how long
          </h2>
          <p className="text-gray-800 text-lg mb-3 leading-relaxed">
            Some records are retained for a limited period where we are legally
            required to keep them or need them for legitimate business purposes,
            for example:
          </p>
          <ul className="text-gray-800 text-lg mb-4 space-y-2 list-disc pl-6">
            <li>
              Payment, invoice, and transaction records — retained for up to 7
              years to meet tax, accounting, and anti-fraud obligations, then
              deleted.
            </li>
            <li>
              Records we must keep to comply with a legal request or to resolve
              disputes.
            </li>
          </ul>
          <p className="text-gray-800 text-lg mb-6 leading-relaxed">
            Retained records are kept only for as long as required and are then
            securely deleted.
          </p>

          <h2 className="text-2xl font-bold text-black mb-4">
            How long it takes
          </h2>
          <p className="text-gray-800 text-lg mb-8 leading-relaxed">
            We verify and process account deletion requests within{" "}
            <strong className="text-black">30 days</strong>. We will email you to
            confirm once your account and associated data have been deleted.
          </p>

          <div className="bg-black/5 rounded-xl p-6">
            <p className="text-gray-700">
              Questions about data deletion or privacy? Contact us at{" "}
              <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>{" "}
              or {SUPPORT_PHONE}, Dar es Salaam, Tanzania.
            </p>
          </div>
        </div>
      </div>
    </SitePage>
  );
};

export default DeleteAccount;
