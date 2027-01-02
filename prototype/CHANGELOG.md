# Changelog

Every push to the live site bumps the version in `package.json` and adds an entry here.
The version shows at the bottom of the Me page, so anyone giving feedback can say which one they saw.

Live app: https://peerhall.pages.dev. Demo with sample data: https://thylacinehq.github.io/peerhall/

## 0.21.2 (2027-01-02)
**Buttons answer to the words on them.** With voice control, saying what a timetable class or a test mark shows now presses it. Nothing looks different.

## 0.21.1 (2027-01-02)
**The sample chat shows the right day.** In the demo, messages from the day before said a weekday instead of "Yesterday" when opened between midnight and 5 am. This also stopped the release check on the live site.

## 0.21.0 (2027-01-02)
**Your grades and marks are saved.** The You page keeps the SGPA, CGPA, targets and test marks you type in, on a laptop and a phone.

- Signed in, they are saved to your account and nobody in your class can see them. They come with "Download" and go when you delete your account. Nothing is read from a college portal.
- The page starts empty with one button to add your grades, and each subject has its own Add mark button. Leave anything you do not have yet empty.
- Every mark has its own test name and its own full marks. Tap a mark to correct or remove it.
- When your class moves to the next semester, "last semester" and "this semester" are asked again.
- If a save does not reach the server, what you typed stays and the page says why.
- The privacy notice has its own line for grades and marks.
- The What's new tour and its button are gone from staging.

## 0.20.1 (2026-12-31, on staging)
**Every page below the menu has a way back.** One arrow, top left, on a laptop and a phone: Timetable, subjects, questions, files, chats, Settings, Help, Terms, Privacy and reports.

- The arrow goes to the page you came from, with your search or filter as you left it. If you opened the page from a link, it goes to the page above it and never leaves Peerhall.
- A page opens at its top. Going back returns you to where you were on the page.
- The browser's Back, or a phone's back gesture, closes an open sheet and keeps the page under it.
- Closing practice no longer leaves it one Back away.
- On a phone, typing in the search box on Notes keeps every letter. It used to keep only the first.
- Your name and class on the sign-in page are written in the same hand as "Explain this page", which is easier to read.
- Terms and Privacy fill the screen, with their sections listed on the left, and say who runs Peerhall and how to write to us.

## 0.20.0 (2026-12-31, on staging)
**The new laptop design is finished.** Every page has Home's frame: a column of cards beside the menu with one bright card on top, one card that says what to do now with the only teal button, and the same space on all sides.

- **Signing in continues the front page.** The camera moves in on the empty page, your name is written on it, the line under the name draws as your class loads, and the page turns into the first card on Home. That page is the loading screen now. If loading takes long it says what it is waiting for, and if it fails you can try again there. Someone already signed in goes straight to Home.
- **Starting a class writes it on that page.** On a laptop, College, Programme, Semester and Division are written under your name as you answer, and clicking a row takes you back to change it.
- **Class questions are real.** Ask your class, your college or everyone on your syllabus, on a module. Answer in words, or point at a page of a note. Say you have the same doubt, or that an answer helped: the most helpful answer goes to the top. Votes count once someone has been in the class for 72 hours. Pick a classmate by name and it shows on their Home under Asked you; only they see why. Questions and answers go through the same academic-only check as chat, a doubtful one waits for a moderator, and anyone can report one. Deleting your account takes your name off what you posted.
- **Class shows what is new, one notice at a time**, then notices beside questions. The timetable is the whole week on one card with the class that is on now, labs as tall blocks and your own study blocks.
- **Subject lists modules shakiest first**, with the module's questions, dates and kept answers in the margin at full height.
- **Notes puts files that need a look first.** Reading a file, the two side columns are one, so the page gets more room.
- **Search is one box.** Results fit one screen: note pages on the left, kept answers, past questions and messages on the right.
- **People shows who is waiting in one bright card**, then everyone, with the chat beside it. A chat with more than 300 messages now shows the newest ones; it used to stop at the oldest.
- **Settings says what each switch does when it is on and when it is off.** Account and data starts with your data. The help form is on its page, with your last reports under it.
- Admins have a Moderation link on You on a laptop too.
- **Chat says what happened.** A refused message comes back to the box with the reason, and a sent one shows at once. Until the AI message check is on, requests to and from people outside the class are hidden, because replies could not be delivered.
- Class and its sidebar say "loading" or "did not load" where they used to say there was nothing.

Not here for real classes yet: module strength and practice, typed grades and marks, study days, group chats, and answers checked by a teacher. Those parts stay hidden.

## 0.19.0 (2026-12-30, on staging)
**The front page is new.** Scrolling moves one camera through one story: the notes, notices and dates of a term scattered over five apps, one page a classmate wrote, and what Peerhall does with it.

- Someone signed out who opens any page inside the app, like /notes, gets the front page, and signing in takes them to the page they asked for. Invite links, Terms, Privacy, Help and the takedown pages open as before.
- Signing out goes to the front page. The address stays the plain site address instead of /about/.
- Tapping the name in the corner runs the story back to the start. Questions and image credits open over the last scene.
- It fits small phones and phones held sideways, keeps your place when the screen turns, and downloads less on a phone.

The new laptop design, first part (0.20.0 finishes it):

- **Home starts with the one thing to do now.** That card comes first and is the biggest, with the only teal button on the page. Under it, one bar takes a pasted notice or a dropped PDF or photo, then the calendar and Read next. On a laptop, today's classes and the questions classmates asked you sit in the sidebar: one bright card for the class that is on with the minutes left, the rest of the day under it, and one question at a time. The three numbers at the top, Coming up, How ready you are and Your subjects are gone from Home: the calendar has the dates and Class has the subjects.
- **Tap the place you are in to start over.** Tapping Home while on Home, or Class while on Class, takes that screen back to how it first opens: top of the page, everything closed. Every place in the menu does it, on a laptop and a phone.
- **The same space around every laptop page.** Cards line up with each other, with one gap on all four sides.
- **Notes is one page of files.** On a laptop the files get the whole width, newest first. The subjects sit above them as chips, and a chip opens its modules with their page counts. Drop a PDF or a photo anywhere on the page to add it. Each card says where the file sits, how far you read, and when some pages need a check; a file that just came in shows its reading there, so the Just came in list is gone.
- **Notes shows what earlier semesters left you.** If your class has notes from before this semester, an Earlier semesters chip sits after the subjects with the number of files. It opens a list by semester with the subjects in each. No older notes, no chip.
- **People is one list of everyone you can message.** What is waiting for you comes first (a chat request or a group invite, with Accept and Decline), then whoever is on the same module as you, your class, other colleges and teachers. Each person is listed once, and tapping a classmate you have never messaged starts the chat. Chats and Groups narrow the same list. Group invites moved here from Me.
- **A message's options are behind an arrow.** Point at a message, or press and hold it on a phone, for Copy and Report. Nothing sits under each message any more.
- **Asking someone outside your class has no long list.** Write what you are stuck on and the topic fills in from your words. If it is wrong, pick a subject and a module.
- **A new You page.** SGPA and CGPA against your targets, half a year of study days with your tests marked, and each subject's mark against its target. You type the numbers in; nothing comes from a college portal. The guide's tone moved to Settings.
- **The laptop rail says its names.** Home, Class, Notes, Search, People and You, each with a word under the icon. People opens your chats, requests and your circle, which used to be beside Home. The separate syllabus tile is gone; Search still covers every college on your syllabus. Class shows from the first day.
- **Home has a class calendar (#11).** A month grid marks every day your class has posted something for (a dot for an exam, a ring for a due, a bar for a holiday or anything else), with the next 14 days listed beside it: days left in a ring, where it was posted, and a box to tick when it is handed in. Tap a day to see what is on it, and tap a thing to read the notice it came from. Every date comes from a notice someone in the class posted; there is no built-in holiday list. Add a date nobody posted, like a holiday, and it becomes a notice too, so a classmate adding the same one merges into it. Weeks start and days are named the way your phone's language does.
- **Everything asks for less and does less.** Signed in, each screen makes fewer requests and downloads less, and typing in a chat, saving a file or adding a whole calendar redraws only what changed. Large files opened earlier are closed when they take too much memory. Nothing looks different.
- **Signing in as someone else on the same tab starts the page over.** The class name and timetable of the person before stayed on screen until a reload.
- A class that did not load is tried again when you open another screen.

## 0.18.1 (2026-12-30, on staging)
- **A failed upload is sent again.** A file that could not be sent (no connection, or the server was down) goes up the next time you open Peerhall. It used to stay on your device for good.
- My reports fits the narrowest phones, and staging's "What's new" button no longer covers Explain's Next button.

## 0.18.0 (2026-12-30, on staging)
Every semester of KTU B.Tech CSE, not just the fifth.

- **Fixed before this reached staging.** A full review of everything below found and fixed these:
  - Dates: a signed-in all-day notice no longer shows a day early. "ml assignment 5 jan" has a date. "Academic Calendar 2026-27, classes begin 5 Jan" means 2027. A last date for exam registration is not an exam.
  - Calendars: two exams on one day stay two, a range keeps its last day, "No, one notice" works, and Undo works after the notice has been sent.
  - Notices for the college or the syllabus: nobody can change one after two people agreed on it, brand-new accounts cannot confirm each other, and no poster is named outside their class. Adding one never takes back your class's own notice.
  - Typing: a classmate's notice or a slow PDF no longer clears what you are writing.
  - Files: a filled-in PDF form is refused with a reason instead of losing its answers, and notes that only link to a page about JavaScript are accepted. All correct leaves unread photo pages for you to check.
  - Me: it says what your account really allows and counts open messages to the team. Its screens open at the top.
  - Search says "60+ pages" when there are more than it lists. Delete is on screen again for saved sheets on a phone.
- **A new page about Peerhall, at /about/.** It follows one handwritten page from the night before an exam to the person who needs it next, then shows two things the app does: paste a class message and keep its date, and search a word to land on its page. It says who Peerhall is for today. On staging it is the first page for anyone not signed in; its Sign in button opens the sign-in screen, and invite links still open the class directly.
- **Me is a list of screens, like a phone's settings.** The notebook stays on top; under it are People, Settings, Help and reports, and Account and data, each a row with one line on what is inside ("2 chats, 1 request waiting", "No reports open", the space used on this device). Each opens its own page at /me/people, /me/settings, /me/help and /me/account, with a way back on a phone. Moderators also get a Moderation row with the late count. Old links such as /me#account open the matching screen. The phone's row of section buttons is gone.
- **Home has a class calendar (#11).** A month grid marks every day your class has posted something for (a dot for an exam, a ring for a due, a bar for a holiday or anything else), with the next 14 days listed beside it and the next exam at the top. Tap a day to see what is on it, and tap a thing to read the notice it came from. Every date comes from a notice someone in the class posted; there is no built-in holiday list. Add a date nobody posted, like a holiday, and it becomes a notice too, so a classmate adding the same one merges into it. Weeks start and days are named the way your phone's language does. A class with no notices yet sees the notice box first on Home; once there are notices it folds to one Paste a notice line above the calendar.
- **One box takes anything.** Type, paste or use your keyboard's mic for a notice as before, or drop, paste or pick a PDF or a photo. An academic calendar or a timetable PDF with text in it becomes a list of its dates to tick (dates already over start unticked), notes and papers open the Add notes sheet with the file already chosen, and a photo or a scanned PDF is said to be one: reading pictures needs AI, which comes later, so you can add it as notes or type the dates. "Looks like: academic calendar. Right?" changes with one tap. "Goes to" picks your class, your college or everyone on your syllabus, suggested from what the text says; a college or syllabus-wide post shows only to you until a second person adds the same thing. The empty preview box is gone: the reading shows once there is something to read. Nothing is added until you say so.
- **Search numbers say what they count (#13).** The counts beside Your class, Your college and the syllabus circle are matching pages now, with the word on them ("25 pages", and "in 2 files" underneath when signed in), not a bare "2" that meant files. The Notes pages tab counts pages, each file says "14 pages match", and its last line says how many more matching pages it has.
- **Notes carry their syllabus scheme (#12).** A file takes the scheme of the syllabus you add it to, and you can change it on the Done screen. Notes and Search show your own scheme's files and files with no scheme; files from another scheme wait behind one "N files from the <scheme> scheme: show" row and carry a small scheme label when shown. Scheme names come from the syllabus data, not a list of years.
- **The staging tour plays once (#10).** The "What's new" walkthrough no longer starts again after signing in or refreshing. It counts as seen the moment it starts, Skip counts every step in it, and signing out keeps the list. The "What's new" button still replays all of it.
- **Subject pages say where the questions are.** A signed-in class has no practice cards or past questions yet, so the module list says so once, and that a past paper added as a PDF is searchable.
- **Adding a file takes one step after sharing.** Every page is placed when you add it, and Open the file is the only button. You only see Check placements if some pages are unsure: one line says how many, with a link. On Check placements, All correct accepts every page in one tap, unsure pages come first, and confident ones fold away until you ask.
- **Notes PDFs with hidden attachments can be added.** Many notes websites tuck files or scripts inside their PDFs, and the app used to turn those away. Now it keeps the pages, drops the attachments and scripts, and stores that clean copy. A file it cannot clean, such as a password-locked one with scripts, is still refused.
- **The syllabus tile opens.** The rail tile below your class is named from your syllabus (for example KTU) and opens search across every college on it. It used to open nothing. Demo class only for now: a signed-in class does not carry its university's name in the syllabus yet.
- **Messages to the team reach a person.** What you send from Report a problem now lands in the moderator console with its acknowledge-by and resolve-by times, and shows as late once one passes. A moderator acknowledges it, replies and resolves it; you see where it stands and the reply under My reports. Moderators see how many cases are late or due within a day on the Me page.
- **Your class's notes show on their modules.** A file placed on Module 3 now counts on Module 3, with its pages, in the subject page and the margin. Before this, every module in a signed-in class said "No notes yet".
- **Exams by their own name.** The countdown, the exam portion and the timetable read the exam's name from the class's notice ("Internal 1 in 3 days"), or say "your next exam". Nothing says "Series 2" any more. "Due this week" now shows when signed in, and the exam link on Home lands on the exam card.
- **Sign-out clears your device.** Signing out, or a different person signing in, clears the previous person's files, saved explanations, drafts and reading state from that browser. The next person is asked their age and terms again.
- **Nothing false on screen.** Removed promises nothing kept (fixed response times, a return day nothing scheduled) and "KTU" in places that should name your own university. The landing page demo is marked "Sample".
- **"Save to my notes" is back, and it comes back to you.** Save the finished sheet from "Explain this page" and it shows under that page next time ("Your saved explanation": the summary and each step). Notes > Saved lists every one. It is kept on this device only, sign-out clears it, and you can delete it.
- **Practice cards come back when they are due.** Each answer sets the card's next day: a miss or "I don't know" tomorrow, a right guess in 3 days, a right answer 3, then 7, 16 and 35 days. A session starts with the cards due today, a confident miss first. The summary says when the missed ones come back, and Home says how many are due today, only when there are some. Kept on this device; Practice is still demo-only.
- **Tester fixes.** The reader's "Where these pages go" list scrolls and merges neighbouring pages on one topic (#4, #5). Sidebar ticks are one size and hidden until Practice exists (#8, #9). The class page puts subjects under the notices, with no empty area (#6).

- **Semesters 1 to 8.** A class in any semester of the KTU 2024 CSE scheme gets its subjects, modules and topics, taken from the KTU scheme and college-hosted copies of the KTU syllabus. Courses the sources could not confirm are marked as unconfirmed. Goes live when migration `20261215000030` is applied.
- **Pick your elective.** Classroom asks once for each choice the semester has (PE-3, or Physics or Chemistry) and shows that course in your subjects. You can change it later. Nobody gets the whole basket.
- **Labs and projects listed.** A signed-in class sees its labs, project and MOOC under Other courses.
- **Explain this page draws like a teacher with a pen.** A small pen nib flies to each spot, pauses, and draws: rings, underlines, marker, brackets, arrows. Notes, tables and graphs are handwritten stroke by stroke on paper slips in the margin. One idea per step, at most three marks, and earlier marks fade back. Tap the page or press Space to finish a drawing, pick a speed (0.75x to 2x), and turn on Read aloud where the browser has a voice. Reduced motion shows each step finished. The old look is still in the demo at `?explain=classic` for comparison.
- **Move the class to the next term.** After a term, Classroom asks "New term?" and any classmate can move the class on. Every move is logged and can be undone one step. Needs migration `20261217000100`.
- **Live class.** The timetable and notices refresh while the app is open. The class header comes from your membership, with the college's own time zone and date order.
- **Your Home remembers.** Done ticks and the page you were reading survive a reload, per account. Home shows what arrived since your last visit, your next class, or that you are caught up.
- **Exams from notices.** A dated exam or series test notice drives the countdown and the exam-eve card.
- **Counts only from people who said yes.** Class counts include only classmates who turned on class counts. Needs migration `20261217000400`.
- **Held for review.** A flagged message or request shows as held and reaches the moderators. Group chats are hidden for now.
- **Flag for review** on a classmate's file or notice. The moderator console shows each takedown's real deadline, objections and restore. An objection can also be closed with the file kept down, and opening one is logged. Needs migration `20261217000500`.
- **Past papers become questions.** Sharing a past paper splits it into questions under the right module. A paper that is taken down takes its questions with it. Needs migration `20261217000600`.
- **Fix a page's topic or a file's kind** and the class sees it too. Needs migration `20261217000300` for the kind.
- **Edit your name** on Me. The data download now covers every table you can read.

## 0.17.1 (2026-12-15)
The reader gets find and a visible fit switch, and shared links look right.

- **Page or width, in sight.** The reader shows a Page / Width switch next to zoom, so fitting the whole page or the page width is one tap.
- **Find in this file.** The search button or Ctrl+F finds a word in the open PDF: "3 of 12", up and down to jump, the line it is on. Scanned pages without text are named, not skipped silently.
- **Links look right when shared.** Pasting a Peerhall link into WhatsApp, Telegram or Slack shows a card with the Peerhall image. An invite link shows "Join <your class> on Peerhall" with the college and how many classmates are in it (never anyone's name), or "Join your class on Peerhall" if the link is wrong.
- **Findable in search.** The home page, terms, privacy, help and report pages have their own titles and descriptions and are listed for search engines. Classes, invite links and everything behind sign-in are kept out of search.
- **Screen readers and voice control.** The timetable marks today in words, and the subject chips on Notes answer to the code they show.

## 0.17.0 (2026-12-14)
A big one: the whole app got a design pass, uploads say who made them, and anyone can report a file.

**Getting in**
- **Invite links ask once.** Opening an invite and signing in no longer asks "Is this your class?" twice.
- **Your class card counts for real.** Once a classmate joins, it says how many of you there are instead of "You are the first one here".
- Sign-in says "You're in", a pasted message with a class code in it just works, and Today, the 404 page and the offline bar were redone.

**Notes and the reader**
- **Who made this?** After an upload you say whose it is: your own notes, a teacher's, a past paper or a book. Books stay in your class; the rest can reach everyone on the same syllabus, or just your class.
- **Add a file** takes a drop or a paste, asks for a name, and warns when the pages look like a different subject.
- Delete and hide have an undo bar. In the reader, "Wrong topic?" moves pages with undo, and the readiness bars are split per subject.

**The daily loop**
- **Search, then practise.** A topic result offers "Practise N cards", and finishing brings you back to your search. Practice shows right and wrong with a mark and a word, not just colour, and tells you when each card comes back.
- **Classroom** puts the class stream first; each subject row shows its marks and how much of it has notes. Add, Clear and Remove can be undone.

**Me, messages, help**
- Me is grouped into Notebook, People, Settings and Account. Sign out everywhere asks first.
- Messages have day separators, grouped runs and a saved draft per chat. Help gives every message a reference number.

**Who sees what**
- **Report content without an account.** The report form works signed out: give your name and email, and a person reads it. A report sent without an account never hides anything by itself.
- **Urgent reports.** An intimate image of you, someone pretending to be you, or a file about you: we act within 2 hours, and signed in, the one file you name is hidden as soon as you send. A government or court order: within 3 hours. Copyright stays 36 hours.
- **Who shared it.** A file shows its sharer's name only to their own class, and never for a teacher's file or a past paper: everyone else sees "a classmate".
- **A removed file says so.** Opening the link to a file taken down after a report says that, instead of "not found".
- **My reports** (was the takedown log) moved to the Me page, with a way to ask for a correction and the grievance officer's contact.
- **Chat imports keep only members.** Importing a WhatsApp chat now drops phone numbers, and names and @mentions of people who are not in your class on Peerhall, before anything is added.
- **Under 18** is still a hard stop; we now count how many people stop there (one number a day, nothing about them).

## 0.16.0 (2026-12-14)
Peerhall is real. https://peerhall.pages.dev now runs on the real server.

- **Real sign-in.** Continue with Google opens Google, and Use email sends a real 6-digit code. Your account, your class and what you post are saved on the server, so you see them on any device.
- **Start or join a real class.** Notices, dates, chat and moderation are stored for real.
- **The demo moved.** The version with sample data, where nothing leaves your browser, is at https://thylacinehq.github.io/peerhall/.
- **Not yet:** uploading files switches on next. Some pages (Today highlights, Practice and the subject page) still show sample content while they are connected.

## 0.15.1 (2026-12-14)
Fits every screen, from a small phone to a 4K TV. New home: https://peerhall.pages.dev

- **Sign-in on smaller laptops.** The "Before you start" box could run off the right and bottom of the screen and only dimmed part of the page. It now sits in the middle of any screen.
- **Big monitors and TVs.** The app used to be a small block of tiny text in empty space. It now scales up to fill the screen, and PDF pages stay sharp.
- **Short laptop screens.** Classroom, Today, Notes and subject pages no longer squeeze three panels into a narrow column, cut off the Practise button or break titles across four lines.
- **Small phones.** Search and subject pages no longer scroll sideways, cards on the Me page stay inside their box, and small buttons are easier to tap.
- **Checked on every release.** Before each release, every page and popup is now opened at 12 screen sizes. Anything that runs off the screen, scrolls sideways, gets cut off or is squeezed stops the release.

## 0.15.0 (2026-12-14)
Ready for a real class: start one, upload for real, and a moderator console.

- **Start your class.** If nobody has sent you an invite, start your class: pick KTU, your college, branch and semester, and Peerhall makes it and gives you a link to share on WhatsApp. If your class is already here, you ask to join and any classmate can let you in. Your college can be added if it is missing.
- **Real uploads.** With the real server switched on, files go to private storage and open through links that expire in 5 minutes, only for people in the class. Notices, confirmations, practice progress and page search are saved on the server. The public site still runs the demo.
- **The real KTU syllabus** (B.Tech 2024, semester 5) is on the server.
- **Moderator console.** One queue for reported messages, takedown requests and flagged notices, with the 7-day legal deadline first. Every action and every case opened is recorded and cannot be edited.
- **Ready for Cloudflare hosting,** with strict security headers. Every push now checks that each server the app talks to is allowed, and only those.
- The accessibility check now measures screens after their animations finish.

## 0.14.1 (2026-12-14)
- Build and test tools upgraded (Vite 7, Vitest 5). The security scan now finds 0 known vulnerabilities.
- The first download is 6 KB smaller: the margin and kept sheets load when you open them.

## 0.14.0 (2026-12-14)
Messages, and a library that understands its files.

- **Messages.** Message a classmate from their name. Anyone else sends a request about a topic ("About: Dijkstra, Module 3"), and you accept, decline or block it; the sender is not told which. Every message is checked before it is delivered: phone numbers, emails, social handles and flirting are stopped with a short reason, and anything unclear is held for review. Report and block are on every chat. Messages live in Me, or on the side rail on a laptop.
- **Files understand themselves.** When you add a PDF, Peerhall guesses what it is ("Looks like: Handwritten notes, Module 3") and you fix it with one tap.
- **A study shelf on Home.** Up to three picks, each with its reason, such as "Series 2 covers Module 3 in 6 days". Using your practice results for it is off until you turn on "Personalise" in Me.
- **Your library.** Notes has Mine, Saved and Class views, a storage meter, and a cleanup list of duplicates, older versions and last term's files. Cleaning up changes only your view, never your classmates'.
- **Privacy page** now explains how chats are stored and checked, and how long they are kept.

## 0.13.1 (2026-12-14)
- **Real database connected.** The Peerhall Supabase project (Mumbai) now has every table, access rule and function. A live check with two test students confirmed neither can read or change the other's data. The public site still runs the demo.
- **Checks on every push.** GitHub now runs the tests, the size budget, the full walk-through, an accessibility audit of 28 screens, and scans for leaked secrets and vulnerable packages.
- **Easier to read.** Dimmed modules and tiles are clearer, and screen readers now name more buttons correctly.
- **Crash reports with no personal data.** Errors are cleaned of emails and numbers, capped at 20 a day, and kept for 30 days.
- **Dates for any country.** Each class has its own time zone and date order, so 05/06 means 6 May in Kerala and May 6 in New York.

## 0.13.0 (2026-12-14)
A calmer first week, smarter PDF handling, and a lighter app.

- **Calm first week.** A new student starts with three tabs, one suggestion for today and their subjects. Tabs and tiles appear as they get something in them (the timetable once someone sets it, practice stats after the first practice), each with a one-time "New" note. "Show everything" in Me turns on the full app at once. Every page still opens by its link.
- **Same notes, spotted.** Adding a PDF you already have, or someone's notes with a few extra pages, says so ("This looks like Arjun's notes with 3 extra pages") and still adds it, crediting both people.
- **Unreadable text caught.** Pages from old-font Malayalam PDFs that come out as junk are marked "Text unreadable" and placed by the pages around them instead of by the junk. Repeated footers and watermarks no longer hide a scanned page. Text is joined by where it sits on the page, so words stop running together.
- **Bigger files, fair limits.** Files up to 150 MB. On the server: 2 GB per person and 50 uploads a day.
- **Who has seen a notice.** Tap "seen via N classmates" to see the names; people who joined in the last 3 days are listed but not counted yet.
- **Delete account choice.** You can also delete the files you shared with your class; otherwise they stay for the class, shown as from a former member.
- **Group invites** appear in Me with Accept and Decline.
- **Lighter.** The first download is about 20% smaller (153 KB to 122 KB gzipped). Every sheet now opens above the page with the page dimmed behind it.

## 0.12.6 (2026-12-14)
- The welcome page now shows the product working: "dijkstra" types itself into a search box and the matching pages, past paper and exam notice appear one by one. A second search, "routing table", shows results widening from your class to your college to everyone on the same syllabus. With reduced motion on, it shows the finished results without animating.

## 0.12.5 (2026-12-13)
- Welcome page now describes the whole product, not just one class: "Everything students know, one search away." Notes, notices and past papers from your class, your college and everyone studying the same syllabus, each page placed on the topic it covers.

## 0.12.4 (2026-12-13)
- New welcome page text: "Everything your class knows, one search away." Every PDF, notice and exam date your classmates share lands on the right topic of your syllabus; the night before the exam, open a topic and it is all there, page by page.

## 0.12.3 (2026-12-13)
Security work from the research pass.

- **PDFs with hidden scripts are refused.** A file carrying JavaScript, launch actions, embedded files or XFA forms is not added; the app says to print it to a new PDF and add that one.
- **Deleting an account really deletes** (server, not switched on yet). Your profile, sign-in, private files and their stored copies go. Files you shared with your class stay for them, shown as from a former member, unless you choose to delete those too. Files under a takedown request always go.
- **New accounts cannot game confirmations.** Confirmations, corrections and flags from someone who joined the class less than 72 hours ago are recorded but do not count yet. Classmates can see who confirmed a notice.
- **Groups.** You can add people who share a class with you; anyone else gets an invite to accept.
- **Tighter limits** on guessing invite codes, old rate records cleaned up hourly, and database functions locked down so the public can call only the three that need it.
- Sign-in codes now expire after 10 minutes.

## 0.12.2 (2026-12-13)
Faster search and a round of bug fixes.

- **Search.** Typing "Dijkstra's" finds the same as "dijkstra", "linkstate" finds "link state", and plurals match. Queries are 2 to 3 times faster because typo matching runs only when exact matches come up short. Re-opening search no longer re-reads every uploaded file, and indexing a big upload no longer freezes the screen.
- **Malayalam in class chats.** Notices written in Malayalam are now found and sorted (before, every keyword rule missed Malayalam letters, and different Malayalam notices were wrongly merged into one). Manglish like "pareeksha maatti vechu" counts as an exam change. Chat exports with year-first dates, Malayalam digits, or Arabic and Chinese am/pm now import.
- **Merging.** The same person posting a notice twice counts once.
- **Deadlines.** Reports and complaints on the server are now due in 7 days, matching the app (the server still said 15).
- **Fixes.** A message like "You joined the lab group?" was dropped as a system line. A corrupted saved takedown list crashed the takedown log. A class with no timetable said "Last set on 1 Jan". Very long file names overflowed on phones.
- **Database.** Indexes for the syllabus, the notes library and the study heatmap.

## 0.12.1 (2026-12-13)
The public demo now starts the way a real student will: the welcome page, age and terms, sign-in, your name, "Is this your class?", then the app.

- Sign-in in the demo is pretend and stays in your browser. Choose "Use email" and type any 6 digits, or "Continue with Google". The class code is DEMO1234.
- Home greets you by the name you gave instead of a made-up student.
- Sign out (in Me) takes you back to the welcome page, so the flow can be walked again.
- The takedown form opens without an account, because the person reporting a copyright problem may not be a student.

## 0.12.0 (2026-12-13)
The first-run screens, every loading and error state, and a backend ready for any college.

- **Welcome and sign-in.** A landing page (`/welcome`), an invite preview at `/j/CODE` that shows the class before you sign in, Google sign-in or a 6-digit email code (no passwords), a name step, and "Is this your class?" before joining. No code yet? One tap asks your classmates on WhatsApp. Sign out is in Me.
- **Clear states everywhere.** Pages show a skeleton after 0.3 s instead of a blank, real progress ("31 of 48 pages"), plain empty states with one action, an offline bar, and "we cannot find this" with a way back instead of silent redirects. PDFs that will not open say why (damaged, locked, too big, connection dropped). A full device says so and loses nothing. All states can be seen at `/dev/states`.
- **Anyone in the class posts.** On the server, a notice posted by several classmates merges into one item and counts each as a confirmation. A date is only "checked" when someone confirms it. A wrong post is hidden when three classmates flag it and it has fewer confirmations than flags. Anyone in the class can update the timetable, with a history of who changed what. Invite codes expire after 30 days and any member can renew them.
- **One model for every college.** Universities, curricula with versions, courses, modules and topics, electives and minors, and topics linked across universities. KTU's 2024 scheme is loaded; nothing else is yet.
- **Safer.** Joining needs the 18+ and terms answers on the server, suspended accounts stop reading class content at once, and invite guessing is rate limited.
- The readiness check now picks a free port for each run, so parallel runs no longer test each other's builds.

## 0.11.3 (2026-12-12)
Legal fixes from the global law research:
- Reports and complaints are now resolved within 7 days, not 15. India's IT Rules changed this on 20 February 2026. The takedown page, the takedown log and the terms say so.
- Peerhall is for people aged 18 and over for now. The "I am under 18 and my parent agrees" option is gone, because a ticked box is not the verifiable parental consent India's DPDP Act needs. Choosing "I am under 18" now explains this and saves nothing. Younger students will come later through their schools.

## 0.11.2 (2026-12-12)
Anyone in the class can post, not only the rep.
- The class stream now shows any classmate's post that reads like a notice, whoever wrote it. Before, only posts from faculty and the rep showed. Questions and chat stay in their subject.
- The timetable says who last set it and that anyone in the class can update it, instead of "set by the class rep".
- Joining a class: anyone already in the class can share the code, not only the rep.

## 0.11.1 (2026-12-12)
Two fixes found by mapping every screen:
- If a screen crashes, you now see "This screen hit a problem" with Try again and Go to Today, and the rest of the app keeps working. Before, the whole page went blank.
- A class whose rep hasn't set the timetable yet now shows "No timetable yet" instead of crashing.

## 0.11.0 (2026-12-12)
Class notices now come in, and the app got safer and lighter.
- **Import class chat** (Classroom). Export your class WhatsApp group (without media) and drop the file in. Peerhall reads it in your browser, picks out the likely notices, and you tick the ones to add. Phone numbers show as their last four digits. Nothing is uploaded.
- **Notices become dated cards.** A notice with a clear date goes straight to Coming up on Today, with the original sender. When a date could mean two things ("5/6") or is only a weekday ("on Monday"), it asks you to pick or confirm first. It never adds a guessed date on its own. Repeats merge ("seen via 3 people").
- **Paste a notice** (Classroom). Paste any notice and see the card it makes before adding it. It reads DD/MM dates, FN/AN sessions, "tomorrow", "before Friday", and a few Malayalam words like "nale".
- **Security fixes** before any real data goes in:
  - A student could no longer change their own college to see another college's files.
  - Uploads must sit in the uploader's own folder, so nobody can point a file record at someone else's upload.
  - "Delete my account" now deletes on the server too, once the cloud database is on.
  - Limits on chat zip files, CSV downloads protected against spreadsheet formulas, a daily cap on reports, report records can't be edited after they're filed, a 1500-page limit on PDFs, and a content security policy.
- **Lighter first load:** 232 KB down to 143 KB. Pages show about half a second sooner on a slow phone.
- The page-routing library is upgraded to version 7, which fixes advisories that reached the browser.
- **MVP readiness gate.** `docs/READINESS.md` lists nine gates every layer must pass, with an honest status. `npm run ready` runs the machine checks: types, tests, build, size budget and the 17-step click-through. No layer is MVP-ready yet. The gaps are real data, keeping work across devices, and a real class using it.

## 0.10.0 (2026-12-11)
Your own PDFs now work end to end, and the app is ready to connect to the cloud database.
- **Add a file** (Notes). Pick a PDF and Peerhall reads every page and puts it on a module and topic. Pages it is unsure about are marked.
- **Review** (open an upload, then Review). Go through the pages, fix any that landed in the wrong place, and download your labels as a CSV. Fixed pages count as checked.
- Search now finds words inside your own uploads.
- Uploads stay on your device for now. They will sync once the cloud database is set up.
- **Data layer and sign-in screen**, ready for Supabase. The live site still runs on demo data until the project exists.
- `npm run e2e` clicks through the whole app in a hidden browser (upload, review, search, takedown, delete account) and fails if any step breaks. `scripts/demo.mjs` runs the same walk in a visible window with a drawn cursor and records a video.

## 0.9.1 (2026-12-11)
- The README no longer has install or clone commands.

## 0.9.0 (2026-12-11)
Three pieces of MVP groundwork, built in parallel and merged:
- **Legal (drafts, to be reviewed by a lawyer):**
  - Terms of use and a privacy notice, with a grievance section. The officer's name and email are still placeholders.
  - A takedown form, opened with "Report this" on any PDF, and a takedown log with acknowledge-by (24 hours) and resolve-by (15 days) dates.
  - A one-time consent screen on first visit: your age, and agreeing to the terms.
  - "Delete my account" on the Me page, which says what is deleted and what stays.
  - A "Share a file" sheet on Notes with the upload warning and an optional CC BY 4.0 licence (off by default).
  - The Me page and terms say Peerhall is not affiliated with KTU.
- **Placement pipeline** (`prototype/scripts/placement/`): puts each PDF page on a module and topic, using a keyword search, then smoothing across neighbouring pages, then an AI step that is ready but not yet run.
  - The label format and the evaluation script are ready for the 30 real PDFs.
  - On the demo PDFs it gets 97 to 99% of modules right, but those numbers depend on a keyword list written for them.
- **Database** (`supabase/`): 27 tables with access rules for Supabase, plus account deletion and a queue for reading PDFs, with 58 tests on a local Postgres. Not connected to the app yet.
- The repo is now under a proprietary licence (`LICENSE`), and the README describes the app as it is today.

## 0.8.0 (2026-12-11)
Team ask: an activity graph, and a timetable students can set themselves.
- **Timetable** (Classroom, then Timetable). The class rep sets the week once for the whole class. Labs show as one tall block, and lunch sits between the periods.
  - Tap a period to see what it is. A free period offers to plan your shakiest module there, in one tap.
  - Change lets anyone fix their own copy: pick a subject, then tap the periods it goes in. "Same as another day" copies a day to the others. Your changes stay on your phone, and "Undo my changes" puts the rep's version back.
  - Times are a typical Kerala college day (9 to 4, six 1-hour periods). KTU has no common bell times, so each rep sets their own.
- **Your study blocks**: your own plan for evenings and weekends, under the timetable. Only you see it.
- **Today** on Home lists today's classes, marks the one on now, and turns each free period into "revise DAA M3". Your study blocks for the day show underneath. On a day without classes it says what tomorrow starts with.
- **When you study** (Me page): days across, morning, afternoon, evening and night down, shaded by minutes. Each cell shows its minutes, so colour is never the only clue. You can switch between this week and the last 4 weeks, and tap a cell for its sessions. One line says where your minutes land. There are no streaks and no "you missed".
- The Studied number and Today's goal on Home now come from the same study minutes as the graph.
- Behind the scenes: `src/data/week.ts` holds the timetable and heatmap logic, with 11 new tests. The study minutes are demo data.

## 0.7.0 (2026-12-11)
MVP step 0: fixes found by the speed, accessibility and syllabus checks. Measured on an emulated cheap phone (4× slower CPU, slow 4G).
- **PDFs open much faster.**
  - From the Notes list, tapping a file now shows the sharp page in 0.8 s (was 4.1 s). The PDF reader loads quietly in the background while the list is open, except when the phone has data saver on.
  - Opening a PDF from a link shows a picture of the page in 1.4 s (was 5.7 s for anything to appear). The sharp page follows at about 5 s, with a small "Sharpening the page" bar on top.
  - The reader, its worker and the file now download together instead of one after another.
- **Bigger tap targets.** Chips, small buttons and text links now respond to a 44 px finger without changing how they look. The page strip in the viewer is now a full-height row of buttons, not 12 px slivers.
- **Search no longer pops the keyboard over results** on a phone when you come back to a search. An empty search box still opens ready to type.
- **The syllabus is now the real KTU 2024 S5 CSE scheme**, read from college-hosted copies of the syllabus because ktu.edu.in could not be read:
  - Every subject shows its course code (PCCST502 and so on).
  - AI is marked as your PE-2 elective, not a core subject.
  - Module names and topic lists follow the syllabus. DAA Module 1 has AVL trees only (red-black trees are gone). DAA Module 4 adds travelling salesman, clique and vertex cover, bin packing, and Monte Carlo and Las Vegas.
  - Classroom lists the rest of the semester: Networks lab, Machine learning lab, Constitution of India.
- **Smaller fixes:**
  - Avatar letters are never under 12 px.
  - Two screen-reader errors are fixed.
  - Some faded colours never showed at all and now do, such as the copper tint on pages placed with low confidence.
  - On a phone, the subject page's "shaky module" and "pick up where you left off" cards no longer run off the right edge.
- Behind the scenes:
  - `npm run previews` draws the page pictures (7 KB each on average). The real backend will make them at upload time.
  - Tests now also pin the syllabus facts (36 tests).

## 0.6.0 (2026-12-10)
Phase 2, part L4: library and search. Built after a research pass (KTU note sites, search design guidance from NN/g and Baymard, search tools, how students hunt for papers).
- **Search** is new, on every screen: a tab on phone, an icon on laptop, or press `/` (or Ctrl+K). It looks inside every page of every PDF, not just file names, plus past exam questions, kept answers and class messages.
- A hit opens the PDF on that exact page. Pages from one file are grouped together, with the matching words in bold.
- It starts in your class and says so. Each search shows how many results your college and all of KTU hold, and one tap widens. It never widens on its own.
- Paste a whole exam question and it names the syllabus topic first ("CN M2 · TCP and congestion control, came 2 times in past papers"), then the pages and past questions on it.
- Spelling slips still match ("dijsktra" finds Dijkstra), and common short forms work: MST, DP, DV, GBN, SVM, FOL and about 20 more find the pages that spell them out. When nothing matches anywhere, it offers a spelling fix or "Ask your class instead".
- Private groups and direct messages never show up in search.
- **Past questions** now sit on the syllabus: each one tagged with year, exam, marks and topic. Topics in the Notes tree and on subject pages show how many times they came (for example "Dijkstra 3×"). Picking a topic in Notes lists its past questions; one from a paper we hold opens on its page.
- **Subject pages no longer look alike:**
  - The Series 2 countdown shows once, in the header.
  - "Pick up where you left off" opens the last page you read in that subject.
  - "Asked most in past papers" lists that subject's top topics.
  - The margin opens on your shakiest module, not Module 1.
  - Topics are tappable chips.
  - Zero counts are hidden.
  - A subject with no class notes says so and points to other colleges' notes.
- Behind the scenes: page text is pulled from the PDFs at build time (`npm run pagetext`), and `node scripts/check-search.mjs` runs sample searches. Past questions are written for the demo, not copied from real papers.

## 0.5.3 (2026-12-10)
- The GitHub repo is now `thylacinehq/peerhall`, and the site moved to https://thylacinehq.github.io/peerhall/. Old /Scholia/ links no longer work.

## 0.5.2 (2026-12-10)
New Home layout, modelled on a calm dashboard pattern the team shared:
- Four numbers up top: days to Series 2, how ready you are, things due this week, time studied.
- How ready you are: one tall bar per module, shown against a striped 100% track. The module you pick turns solid.
- Today's goal: a half-circle showing minutes practised against today's target.
- Coming up: each due item has a ring that closes as the date gets near, and a tick to mark it done.
- Your guide: one suggestion with one button. "Ask your class instead" sits underneath.
- Focus module: right, tried and kept for the module to work on, with Practise and Read notes.
- Your circle: who is studying now, and the questions sent to you.
- On phone the guide comes first.
- Behind the scenes: the light theme's colours were tuned so it is ready for a later light-mode switch. Dark stays the default.

## 0.5.1 (2026-12-10)
- New name: **Peerhall**. The team picked it: your peers' notes and answers, in one shared hall, kept for the next batch.
- The app, page title, demo PDFs and share links now say Peerhall. The web address stays /Scholia/ until the GitHub repo is renamed.

## 0.5.0 (2026-12-10)
Phase 2 begins: the notes viewer shows the real PDF.
- Pages are drawn from the original PDF with pdf.js, exactly as uploaded, never reformatted. Sharp on high-density screens, redrawn on resize.
- Loading shows real progress (file, then page), and a clear error with "Try again" if a file fails.
- The PDF reader loads only when you open a file, so Home stays fast.
- Demo PDFs are generated samples (marked as such on every page), one per seeded file: slides, handwritten-style notes, board photos.
- Between 1024 and 1279px wide, the side panel now sits under the page so the page is not squeezed.
- Not yet: in-app zoom on phone (pinch-zoom works), selectable text.

## 0.4.1 (2026-12-10)
- Fixed: due dates now count calendar days. Two things due on the same date used to show different countdowns ("in 2 days" and "in 3 days") depending on the time of day.
- The version number now shows at the bottom of the Me page.

## 0.4.0 (2026-12-10), `ad36bde`
Team feedback: pages felt crowded, and could be more organized.
- Home goes from 7 tiles to 4: your guide, how ready you are, coming up (due list beside the calendar), your circle.
- Each fact shows once. The exam countdown lives in the header only; repeated due and shaky counts are gone.
- Boxes inside tiles became divider lines. Series 1 marks are one line on Home; the full breakdown stays on Me.
- Notes: new files show one detail line and a module summary instead of four page tags. File cards drop the preview text and show two topics, then "+N more".

## 0.3.0 (2026-12-09), `4d86f31`
- Design rounds 10 to 12. Each colour means one thing: copper is shaky only, teal is solid and primary actions only.
- Practice no longer shows the kept answer before you answer the card.
- Kept answers now clamp to three lines (a CSS conflict had disabled it everywhere).
- `DESIGN.md` rewritten for the dark bento system.
- First version published on GitHub Pages.

## 0.2.0 (2026-12-09), `4d001b4`
- Re-seeded on the KTU 2024 S5 syllabus: DAA, CN, ML, AI and MC with their real module splits.

## 0.1.0 (2026-12-05), `8cff240`
- First web prototype: Home, Classroom and Subject pages, Notes with search and a viewer, Ask, Practice, Me.
