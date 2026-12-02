import type { Metadata } from "next";
import Link from "next/link";
import { PRODUCT_NAME } from "@/lib/brand";
import { LEGAL } from "@/lib/legal";
import { LegalPage, Mail, Section } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: `Privacy policy · ${PRODUCT_NAME}` };

// Written against what the code actually stores and sends. When a feature
// starts collecting or sharing something new, this page changes with it.
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro={
        <p>
          {PRODUCT_NAME} is an operations workspace for short-term rental teams, run by {LEGAL.operator} in {LEGAL.country}. This page explains what personal
          data it holds, why, who else touches it and what you can ask us to do with it.
        </p>
      }
    >
      <Section title="Who is responsible">
        <p>
          Each company that signs up decides what goes into its own workspace: its staff, its property owners and the guests of its listings. For that data the
          company is in charge and {LEGAL.operator} processes it on the company&apos;s behalf. If you are a staff member, an owner or a guest, your first contact
          is the company that added you. You can also write to us and we will pass the request on or help directly.
        </p>
        <p>
          For account details of the person who signs up a company, and for running the service itself, {LEGAL.operator} is responsible. Contact: <Mail />.
        </p>
      </Section>

      <Section title="What we hold">
        <ul>
          <li>
            <b>Account details</b> for staff and owners: name, email and a password, which is stored only as a one-way hash and never readable by anyone.
          </li>
          <li>
            <b>Staff profiles</b>, filled in by the company or the person: job title, team, manager, start date, phone, WhatsApp, preferred name, bio, skills
            and languages. Optional personal fields: personal email, date of birth, home address, blood group and emergency contacts. Personal fields are seen
            only by the person and the company&apos;s admins and HR. Emergency contacts are also visible to the person&apos;s team lead.
          </li>
          <li>
            <b>Work records</b>: shifts, check in and check out times, leave, overtime requests, approvals and the audit trail behind them, salary and monthly
            payroll.
          </li>
          <li>
            <b>Links to documents</b> such as contracts or ID scans that live elsewhere, for example in Google Drive. {PRODUCT_NAME} stores the link, not the
            file.
          </li>
          <li>
            <b>Property and listing details</b>, including door codes and Wi-Fi passwords that staff need for their work.
          </li>
          <li>
            <b>Guest information</b> from the Airbnb emails the company forwards to {PRODUCT_NAME}: guest name, listing, dates, booking code, amounts
            and the text of reviews. Guest message threads are not taken in.
          </li>
          <li>
            <b>Technical data</b>: a sign-in cookie, the team you last picked and the IP address of sign-in attempts, used only to block password guessing.
            If you turn on notifications, your browser&apos;s push address.
          </li>
        </ul>
        <p>We do not sell personal data, show ads or track you across other sites.</p>
      </Section>

      <Section title="Why we use it">
        <ul>
          <li>To run the workspace the company signed up for: tasks, shifts, attendance, leave, payroll, listings, reviews and the owner portal.</li>
          <li>To keep accounts secure: sign-in, lockout after repeated failed attempts and an audit trail of approvals.</li>
          <li>To find and fix errors.</li>
        </ul>
        <p>
          The legal basis is the contract with the company that uses {PRODUCT_NAME}, that company&apos;s legitimate interest in running its operations and, for
          optional profile fields, the consent of the person who fills them in.
        </p>
      </Section>

      <Section title="Who else handles it">
        <p>Only the services needed to run {PRODUCT_NAME}, each limited to its job:</p>
        <ul>
          <li>
            <b>Vercel</b> hosts the app. <b>A managed PostgreSQL provider</b> stores the database.
          </li>
          <li>
            <b>Sentry</b> receives error reports, if enabled. Cookies, request headers and request bodies are removed before a report leaves the app.
          </li>
          <li>
            <b>Anthropic or OpenAI</b>, only if the company switches on AI features and adds its own key. Listing and review text is sent to write summaries and
            suggestions. Door codes, Wi-Fi details and internal notes are removed first.
          </li>
          <li>
            <b>Google</b>, only if the company connects Google Sheets or Drive: listing details are copied into the company&apos;s own spreadsheet.
          </li>
          <li>
            <b>Discord or Slack</b>, only if the company connects them for notifications.
          </li>
          <li>
            <b>Your browser&apos;s push service</b> (Google, Apple or Mozilla), only if you turn on notifications. Notice text is never put in a notification.
          </li>
          <li>
            <b>Airbnb</b>: {PRODUCT_NAME} reads the public listing page and, if connected, the listing&apos;s calendar export link. It never logs in to Airbnb
            or sends guests messages.
          </li>
        </ul>
        <p>Some of these services are outside {LEGAL.country}, so data may be stored or processed in other countries, including the United States.</p>
      </Section>

      <Section title="Cookies">
        <p>
          {PRODUCT_NAME} sets only the cookies it cannot work without: one that keeps you signed in and one that remembers which team you were looking at. There
          are no analytics, advertising or tracking cookies, so there is nothing to accept or refuse.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p>
          The full text of an Airbnb email is kept for 90 days, then cleared. What was read from it, such as dates, amounts and the review, stays with the
          booking. An email still waiting for a person in the Review inbox keeps its text until it is dealt with.
        </p>
        <p>
          Everything else stays while the company&apos;s workspace is active. When a person leaves, the company deactivates their account. Work records and payroll may need
          to be kept afterwards because employment and tax rules require it. A company can ask us to close its workspace at <Mail />, and we then delete its
          data, except where the law requires us to keep something.
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          You can ask to see the personal data held about you, to correct it, to have it deleted or to receive a copy. Staff can correct most of their own
          profile in the app. For anything else, ask the company you work with or write to <Mail />. We answer within 30 days. If something can&apos;t be deleted
          because the law requires it, we say what and why.
        </p>
      </Section>

      <Section title="Security">
        <p>
          Connections are encrypted. Passwords are hashed. Stored secrets such as calendar links and AI keys are encrypted. Every company sees only its own data,
          and inside a company each team sees only its own. Owners in the portal see only their own properties and never door codes, internal notes or staff.
        </p>
      </Section>

      <Section title="Children">
        <p>{PRODUCT_NAME} is a workplace tool for adults. It is not meant for anyone under 18 and we do not knowingly hold data about children.</p>
      </Section>

      <Section title="Changes">
        <p>
          When this policy changes, the date at the top changes too. For significant changes we tell each company&apos;s admins before they take effect. See also
          the{" "}
          <Link href="/terms" className="text-primary hover:underline">
            terms of service
          </Link>
          .
        </p>
      </Section>
    </LegalPage>
  );
}
