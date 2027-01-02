import { Link } from 'react-router';
import { features, isRealBuild } from '../../data/features';
import { Fact, GrievanceOfficer, LegalDoc, NOT_AFFILIATED } from './LegalDoc';

export function PrivacyPage() {
  return (
    <LegalDoc title="Privacy notice">
      <h2>Who we are</h2>
      <p>Peerhall is the data fiduciary for the details below. {NOT_AFFILIATED}</p>
      <ul>
        <li>Run by: <Fact of="companyName" /></li>
        <li>Address: <Fact of="companyAddress" /></li>
        <li>Contact email: <Fact of="contactEmail" /></li>
      </ul>
      <p>To report a problem from inside the app, use <Link to="/help">Report a problem</Link>.</p>
      <p>This notice follows India's Digital Personal Data Protection Act, 2023 and the DPDP Rules, 2025. The main duties under the Rules start on about 13 May 2027. We are following them from the start.</p>

      <h2>What we collect, and why</h2>
      <ul>
        <li>Account: your name, college, class and an email address to sign in with. If you use Google, Google tells us your name and email address; we get nothing else from your Google account. To know who you are and which class you are in.</li>
        <li>Uploads: the files you add and what you write about them. To show them to your class and to place them on your syllabus.</li>
        <li>Class messages: questions and answers you post in your class. To keep the answers that help.</li>
        <li>Chat messages: what you send and receive in direct chats and message requests. To deliver them, and to keep chats academic and safe.</li>
        <li>Study activity: which modules you open and your practice answers. To tell you what to study next.</li>
        <li>Grades and marks: the ones you type in on your own page, with your targets. To show them back to you. Nobody in your class can see them, and we do not read your college portal.</li>
      </ul>
      <p>We do not sell your data. We do not use it for ads. We do not collect your college login or password.</p>

      <h2>Crash reports</h2>
      <p>When the app breaks, it can send a short report so we can fix it. A report holds: a message with emails, numbers, web addresses and long codes removed; the names and line numbers of the app's own files; the kind of page you were on (like "a note", never which one); the app version; your browser family (like Chrome); and the time. It holds no name, account, class, file name or text you wrote. We use your network address for a moment to stop one device from flooding us, and we do not keep it with the report. Reports are deleted after 30 days. {isRealBuild ? 'They are sent to our database.' : 'In this demo they stay in your browser.'}</p>

      <h2 id="chat">Chat messages</h2>
      <p>Chats are not end-to-end encrypted. We store your messages on our server, encrypted at rest, and we hold the keys. We do it on purpose: it lets us check messages, act on reports and show your chats on every device you sign in on.</p>
      <ul>
        {features.moderation ? (
          <li>Every message is checked by a program before it is delivered. Some are also checked by an AI model (Anthropic's Claude). That check sees only the message text, not your name or college, and the AI provider is not meant to keep it.</li>
        ) : (
          <li>Every message is checked by a program before it is delivered. A message that needs a second look waits until a Peerhall moderator reads it. Messages in a chat with someone outside your class are meant to be checked by an AI model (Anthropic's Claude), which sees only the message text. That check is not switched on yet, so those messages wait and are not delivered until it is.</li>
        )}
        <li>A message that is reported, or that our checks hold back, can be read by a Peerhall moderator. Nobody else reads your chats.</li>
        <li>Classmates can message each other. Anyone else has to send a request first, about a topic, and you can accept, decline or block it. The sender is not told which.</li>
        <li>Phone numbers, e-mail addresses, social handles, links, pictures and files are not allowed until both people have replied, and contact details are never allowed. Chats are for studying.</li>
        <li>Repeated messages that break these rules pause your chat for 24 hours, and a moderator reviews the account.</li>
      </ul>

      <h2>Where it is stored</h2>
      {isRealBuild ? (
        <>
          <p>Your account, class, messages, study activity, grades and marks are stored with Supabase, in the Mumbai region (India). Uploaded files are kept with Cloudflare R2. This site is served by Cloudflare Pages.</p>
          <p>Other services handle some of it for us:</p>
          <ul>
            <li>Resend sends the sign-in code email, from mail.thylacine.site. It sees your email address and the code.</li>
            <li>Google, if you choose "Continue with Google". It learns that you signed in to Peerhall.</li>
            <li>Anthropic, only for the AI message check described above, and only once that check is switched on.</li>
            {features.explain && (
              <li>Google's Gemini AI, only when you use "Explain this page". It gets the words on that page, a picture of the page, its syllabus topic and any question you type. We do not add your name or account, but a name written on the page is sent with it. We use Google's paid service: Google says it does not use what we send to improve its products and keeps it for a limited time to check for misuse. The Peerhall team also tests this on Google's free service, where Google may use what is sent to improve its products and people may read it.</li>
            )}
          </ul>
          <p>Some of these services may handle data outside India. Files you add on this device stay on this device until sharing with your class is switched on.</p>
        </>
      ) : (
        <p>We store it with Supabase, in the Mumbai region (India). Uploaded files may be kept with Cloudflare R2. The demo on this site has no server: everything you try in it stays in your own browser.</p>
      )}

      <h2>How long we keep it</h2>
      <ul>
        <li>Account details, study activity, grades and marks: until you delete your account.</li>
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
        <li>
          Ask us to erase it.{' '}
          {features.accountDelete
            ? 'The Notebook page has "Delete account". It erases your data and your sign-in straight away and signs you out. You choose whether files you shared with your class go too. The list of what goes and what stays is below.'
            : 'Deleting from the app is not switched on yet. Until it is, write to the grievance officer below and we will delete it by hand.'}
        </li>
        <li>Complain to our grievance officer, below. If we do not fix it, you can complain to the Data Protection Board of India.</li>
        <li>Name a nominee, a person who can use these rights for you if you die or cannot act. Until the setting exists, write to the grievance officer with the person's name and contact.</li>
      </ul>
      <p>You can take back your consent at any time. It is as easy to take back as to give.</p>

      <h2>Under 18</h2>
      <p>Peerhall is for people aged 18 and over. We do not knowingly collect data from anyone under 18; under the DPDP Act that would need a parent's or guardian's verifiable consent, which we do not collect yet.</p>
      <p>When someone answers that they are under 18, we add one to a count for that day. The count is a number and nothing else: no name, account, address or device.</p>

      <h2>Reports from people without an account</h2>
      <p>Anyone can report content without signing in. We keep the name and email they give and the report itself, so we can act on it and write back, for 3 years like any takedown report. To stop one address from flooding us we keep a one-way scrambled form of the network address for a day, never the address itself.</p>

      <h2>Chats you import</h2>
      <p>A WhatsApp export is read in your browser and the file is never uploaded. Before any notice from it is added, phone numbers are taken out, and the names and @mentions of people who are not in your class on Peerhall are replaced with "Someone in the chat".</p>

      <h2>Who shared a file</h2>
      <p>Your name shows on a file you share only to people in your own class. A teacher's file or a past paper you share shows "a classmate", even to your class, and anyone outside your class sees "a classmate" too.</p>

      <h2 id="deletion">When you delete your account</h2>
      <ul>
        <li>Deleted: your name, sign-in, notebook, practice history, and files you uploaded that are not shared.</li>
        <li>Stays, with your name removed: answers your class kept, because others rely on them.</li>
        <li>Stays for 3 years: takedown reports you filed or that named you.</li>
        <li>Stays if the law says we must keep it.</li>
      </ul>
      <p>Files you shared with your class are your choice. By default they stay for the class, shown as from a former member, with your name removed. If you tick "Also delete the files I shared with my class", they are deleted with your account.</p>

      <h2 id="grievance">Grievance officer</h2>
      <GrievanceOfficer />

      <p>
        Read the <Link to="/terms">terms of use</Link> too.
      </p>
    </LegalDoc>
  );
}
