import type { Metadata } from "next";
import Link from "next/link";
import { PRODUCT_NAME } from "@/lib/brand";
import { LEGAL } from "@/lib/legal";
import { LegalPage, Mail, Section } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: `Terms of service · ${PRODUCT_NAME}` };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      intro={
        <p>
          These terms apply when you create a company on {PRODUCT_NAME}, join one by invitation or use the owner portal. {PRODUCT_NAME} is run by {LEGAL.operator}{" "}
          in {LEGAL.country}. By using it you agree to these terms and to the{" "}
          <Link href="/privacy" className="text-primary hover:underline">
            privacy policy
          </Link>
          .
        </p>
      }
    >
      <Section title="Accounts">
        <ul>
          <li>You must be at least 18 and able to agree to these terms, for yourself or for the company you sign up.</li>
          <li>The person who creates a company becomes its admin and is responsible for who they invite and what they give them access to.</li>
          <li>Keep your password to yourself. Tell your admin, or us, straight away if you think someone else has used your account.</li>
          <li>Owner portal accounts are created by the property team and see only that owner&apos;s properties.</li>
        </ul>
      </Section>

      <Section title="Your data">
        <p>
          Everything a company puts into {PRODUCT_NAME} stays the company&apos;s. We use it only to run the service for that company, as the privacy policy
          describes. The company is responsible for having the right to add the people and information it adds, including staff details and guest
          information from booking platforms, and for telling those people as the law requires.
        </p>
      </Section>

      <Section title="Acceptable use">
        <p>Don&apos;t use {PRODUCT_NAME} to:</p>
        <ul>
          <li>break the law or the rules of a booking platform such as Airbnb, including its reviews and off-platform payment policies</li>
          <li>store data you have no right to hold, or anything harmful such as malware</li>
          <li>try to reach another company&apos;s data, get around access limits or overload the service</li>
          <li>copy or resell the service itself</li>
        </ul>
        <p>We may suspend an account that does any of this, and tell the company&apos;s admin why.</p>
      </Section>

      <Section title="Numbers, AI and integrations">
        <ul>
          <li>
            Occupancy, rates, payouts, payroll and listing health scores are worked out from the data available to {PRODUCT_NAME}, such as booking emails,
            calendar exports and records your team enters. They can be incomplete or wrong. Check anything that matters, especially before paying someone or
            making a financial decision.
          </li>
          <li>AI suggestions and summaries can be wrong. A person should review them before they are used or sent to anyone.</li>
          <li>
            Connections to Airbnb, Google, Discord, Slack and AI providers depend on those services. If they change or stop working, the related feature may stop
            too.
          </li>
        </ul>
      </Section>

      <Section title="Availability and changes">
        <p>
          We work to keep {PRODUCT_NAME} running and your data safe, but the service is provided as it is, without a promise that it will always be available or
          free of errors. We may add, change or remove features. If we change these terms in a way that matters, we tell company admins before the change takes
          effect.
        </p>
      </Section>

      <Section title="Price">
        <p>
          {PRODUCT_NAME} takes no payments in the app. Any fee is agreed separately with the company in writing, and nothing is charged without that agreement.
        </p>
      </Section>

      <Section title="Ending">
        <p>
          A company can stop using {PRODUCT_NAME} at any time and ask us to close its workspace at <Mail />. Its data is then deleted as the privacy policy
          describes. We may close a workspace that breaks these terms, after telling its admin where we reasonably can.
        </p>
      </Section>

      <Section title="Liability">
        <p>
          As far as the law allows, {LEGAL.operator} is not liable for indirect losses, lost profits or lost bookings, or for decisions made on the numbers or
          suggestions in {PRODUCT_NAME}. Nothing in these terms limits liability that the law does not allow to be limited.
        </p>
      </Section>

      <Section title="Law">
        <p>
          These terms are governed by the laws of {LEGAL.country}, and the courts of {LEGAL.country} decide any dispute, unless the law of the country you live in
          gives you a right to bring it elsewhere.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions about these terms: <Mail />.
        </p>
      </Section>
    </LegalPage>
  );
}
