import { Link } from 'react-router';
import { features } from '../../data/features';
import { Fact, GrievanceOfficer, LegalDoc, NOT_AFFILIATED } from './LegalDoc';

export function TermsPage() {
  return (
    <LegalDoc title="Terms of use">
      <h2>What Peerhall is</h2>
      <p>Peerhall is a study app for engineering students. It holds your class notes, questions and practice in one place.</p>
      <p>{NOT_AFFILIATED} It is not run, checked or endorsed by the university or by any college.</p>

      <h2>Who runs it</h2>
      <ul>
        <li>Run by: <Fact of="companyName" /></li>
        <li>Address: <Fact of="companyAddress" /></li>
        <li>Contact email: <Fact of="contactEmail" /></li>
      </ul>

      <h2>Who can use it</h2>
      <p>You must be 18 or older to use Peerhall.</p>

      <h2>What you upload</h2>
      <ul>
        <li>Upload only your own notes, or material you have permission to share.</li>
        <li>Do not upload textbook scans, paid course material or papers marked as not for sharing.</li>
        <li>You stay the owner of what you upload. You give Peerhall permission to store it and show it to the classmates you share it with.</li>
        <li>If you choose the CC BY 4.0 box on a file, other colleges may reuse it if they credit you. It is off unless you switch it on.</li>
      </ul>

      <h2>What you must not do</h2>
      <ul>
        <li>Post other people's personal details.</li>
        <li>Post abuse, threats or false claims about people.</li>
        <li>Try to break into other accounts or the app.</li>
        <li>Share your account with anyone else.</li>
      </ul>

      <h2>Answers and notes</h2>
      <p>Answers a class keeps, and notes a teacher has checked, are shown with who wrote them. Peerhall does not promise any answer is right. Check important facts with your teacher.</p>

      <h2>Reports and takedowns</h2>
      <p>
        If a file or page should not be here, use the <Link to="/takedown">report form</Link>. We may hide a file while we look at it. We may remove files, or close accounts, that break these terms.
      </p>

      <h2>Deleting your account</h2>
      <p>
        {features.accountDelete ? 'You can delete your account from the Notebook page.' : 'Deleting from the app is not switched on yet. Until it is, write to the grievance officer below and we will delete it by hand.'} What is deleted and what stays is explained in the <Link to="/privacy#deletion">privacy notice</Link>.
      </p>
      <p>When you delete your account you choose what happens to files you shared with your class. By default they stay for the class, shown as from a former member. You can choose to delete them too.</p>

      <h2>Changes</h2>
      <p>If these terms change in a way that matters, we will ask you to accept them again.</p>

      <h2 id="grievance">Grievance officer</h2>
      <GrievanceOfficer />
    </LegalDoc>
  );
}
