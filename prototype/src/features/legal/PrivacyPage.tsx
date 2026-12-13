import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { GrievanceOfficer, LegalDoc, NOT_AFFILIATED } from './LegalDoc';

export function PrivacyPage() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return (
    <LegalDoc title="Privacy notice">
      <h2>Who we are</h2>
      <p>Peerhall is the data fiduciary for the details below. {NOT_AFFILIATED}</p>
      <p>This notice follows India's Digital Personal Data Protection Act, 2023 and the DPDP Rules, 2025. The main duties under the Rules start on about 13 May 2027. We are following them from the start.</p>

      <h2>What we collect, and why</h2>
      <ul>
        <li>Account: your name, college, class and a way to sign in. To know who you are and which class you are in.</li>
        <li>Uploads: the files you add and what you write about them. To show them to your class and to place them on your syllabus.</li>
        <li>Class messages: questions and answers you post in your class. To keep the answers that help.</li>
        <li>Chat messages: what you send and receive in direct chats and message requests. To deliver them, and to keep chats academic and safe.</li>
        <li>Study activity: which modules you open, practice answers and marks you enter. To tell you what to study next.</li>
      </ul>
      <p>We do not sell your data. We do not use it for ads. We do not collect your college login or password.</p>

      <h2>Crash reports (draft)</h2>
      <p>When the app breaks, it can send a short report so we can fix it. A report holds: a message with emails, numbers, web addresses and long codes removed; the names and line numbers of the app's own files; the kind of page you were on (like "a note", never which one); the app version; your browser family (like Chrome); and the time. It holds no name, account, class, file name or text you wrote. We use your network address for a moment to stop one device from flooding us, and we do not keep it with the report. Reports are deleted after 30 days. In the prototype they stay in your browser.</p>

      <h2 id="chat" className="scroll-mt-5">Chat messages</h2>
      <p>Chats are not end-to-end encrypted. We store your messages on our server, encrypted at rest, and we hold the keys. We do it on purpose: it lets us check messages, act on reports and show your chats on every device you sign in on.</p>
      <ul>
        <li>Every message is checked by a program before it is delivered. Some are also checked by an AI model (Anthropic's Claude). That check sees only the message text, not your name or college, and the AI provider is not meant to keep it.</li>
        <li>A message that is reported, or that our checks hold back, can be read by a Peerhall moderator. Nobody else reads your chats.</li>
        <li>Classmates can message each other. Anyone else has to send a request first, about a topic, and you can accept, decline or block it. The sender is not told which.</li>
        <li>Phone numbers, e-mail addresses, social handles, links, pictures and files are not allowed until both people have replied, and contact details are never allowed. Chats are for studying.</li>
        <li>Repeated messages that break these rules pause your chat for 24 hours, and a moderator reviews the account.</li>
      </ul>

      <h2>Where it is stored</h2>
      <p>We store it with Supabase, in the Mumbai region (India). Uploaded files may be kept with Cloudflare R2. The demo on this site has no server: everything you try in it stays in your own browser.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Account details and study activity: until you delete your account.</li>
        <li>Uploads: until you remove them or delete your account.</li>
        <li>Chat messages: 1 year, then deleted. Requests and strikes go after 1 year too.</li>
        <li>A message that was reported, with the few before it, is kept for 180 days after a moderator decides, in case you want to appeal. Then it is deleted.</li>
        <li>Takedown reports: 3 years, so we can show what we did.</li>
        <li>An account that is not used for 2 years is deleted after we warn you.</li>
      </ul>

      <h2>Your rights</h2>
      <p>Under the DPDP Act you can:</p>
      <ul>
        <li>Ask for a summary of what we hold about you, and see it. The Notebook page has "Download everything".</li>
        <li>Correct what is wrong, and complete what is missing.</li>
        <li>Ask us to erase it. The Notebook page has "Delete my account".</li>
        <li>Complain to our grievance officer, below. If we do not fix it, you can complain to the Data Protection Board of India.</li>
        <li>Name a nominee, a person who can use these rights for you if you die or cannot act. Until the setting exists, write to the grievance officer with the person's name and contact.</li>
      </ul>
      <p>You can take back your consent at any time. It is as easy to take back as to give.</p>

      <h2>Under 18</h2>
      <p>Peerhall is for people aged 18 and over. We do not knowingly collect data from anyone under 18; under the DPDP Act that would need a parent's or guardian's verifiable consent, which we do not collect yet.</p>

      <h2 id="deletion" className="scroll-mt-5">When you delete your account</h2>
      <ul>
        <li>Deleted: your name, sign-in, notebook, marks, practice history, and files you uploaded that are not shared.</li>
        <li>Stays, with your name removed: answers your class kept, because others rely on them.</li>
        <li>Stays for 3 years: takedown reports you filed or that named you.</li>
        <li>Stays if the law says we must keep it.</li>
      </ul>
      <p>Files you shared with your class are your choice. By default they stay for the class, shown as from a former member, with your name removed. If you tick "Also delete the files I shared with my class", they are deleted with your account.</p>

      <GrievanceOfficer />

      <p className="!mt-7">
        Read the <Link to="/terms">terms of use</Link> too.
      </p>
    </LegalDoc>
  );
}
