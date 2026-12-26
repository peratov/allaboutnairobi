---
title: Terms and privacy
short_title: Terms
description: What this site collects, including for analytics and Google ads, what it promises (not much), and the limits of the information on it.
date_created: 2026-01-10
date_updated: 2026-12-23
---

## Privacy

This site is static HTML. There is no account to create and no newsletter
that requires your name.

{% if GA_MEASUREMENT_ID %}**This site uses Google Analytics.** It records which pages are read, roughly
where in the world readers are, and which links they follow. That is used for
one thing: working out which guides are worth writing and which are failing
people. Google receives this data and applies
[its own privacy policy](https://policies.google.com/privacy) to it.

{% endif %}**This site uses Microsoft Clarity.** It counts visits and records how people
move through a page &mdash; scrolling, clicking, where attention stalls &mdash;
and can replay an anonymised session. That is used to find guides where
readers visibly get stuck. Microsoft receives this data under
[its own privacy statement](https://privacy.microsoft.com/privacystatement).

**The calculators are masked from that recording.** Every calculator on this
site is marked so Clarity cannot capture what is typed into it. Your salary,
your rent and your household budget are not in any session replay.

{% if ADSENSE_CLIENT %}**This site shows ads from Google AdSense.** They pay for the time it
takes to keep the figures checked and dated. Third-party
vendors, including Google, use cookies and similar storage to show those ads,
to measure them and to stop fraud. Where you allow it, Google's advertising
cookies let it and its partners show you ads based on your earlier visits to
this site and to other sites. Readers in the European Economic Area, the
UK and Switzerland are asked first, through Google's own consent message,
before any of that is set. Google explains what it does in
[How Google uses information from sites that use its services](https://policies.google.com/technologies/partner-sites).

You can turn personalised ads off at any time in
[Google's My Ad Center](https://myadcenter.google.com/), and for many
advertising companies at once at
[aboutads.info](https://www.aboutads.info/choices/) or
[youronlinechoices.eu](https://www.youronlinechoices.eu/). You will still see
ads, just not ones chosen from your browsing. Ads are not shown on private
pages - a lost and found listing's own link, a place's portal - or on pages
with nothing on them but a form or a message, and nothing on this site is
written or changed for an advertiser.

{% endif %}**In the European Economic Area, the UK and Switzerland, you are asked
first.** Neither Google Analytics nor Clarity is loaded, and no advertising
cookie is set, until you answer Google's consent message. If you say no, or
never answer, they stay off and the site works exactly the same. You can change
your answer at any time with **Privacy and cookie settings** at the foot of
every page.

Anywhere, you can opt out of the analytics with any tracker blocker, with
[Google's opt-out add-on](https://tools.google.com/dlpage/gaoptout), or with
[Clarity's opt-out](https://privacy.microsoft.com/privacystatement). None of
the site's content or calculators depends on analytics, so blocking it costs
you nothing.

**The calculators never send your data anywhere.** Every calculator on
[/tools](/tools) runs entirely in your browser. What you type is not
transmitted, logged or stored on a server. The budget planner remembers your
figures in your own browser's storage, and nowhere else. You can confirm this
by opening your browser's network tools and watching &mdash; the only outbound
requests are the analytics and advertising ones described above. Those send
the address of the page you are on, so a figure only reaches them if it is in
that address, as in a link you followed or shared.

**The live radio player connects you to the station, and only when you press
play.** On [/radio](/radio) each stream comes straight from that station's own
streaming server, not through this site, so the station or its streaming
provider sees your IP address and that you are listening - as it would on the
station's own website. Nothing is requested from any station until you press
play, and stopping a station closes the connection.

A few things are remembered *on your own device* using browser storage:

- which items you have ticked on a checklist, so you do not lose your place
  when you reload the page in a queue
- the exchange rate you set for currency conversions
- the radio station you last played, and its volume
- on [Nairobi Pulse](#pulse), the constituency your last location check
  found, and the answer you gave to each question; whether to ask you
  questions at all, how many you have been asked this visit, and whether you
  said not to ask again
- on the [feedback board](#feedback), which ideas you voted for
- if you turned on [notifications](#notifications), that they are on, and
  whether the installed app has already offered them

You can clear all of them by clearing site data in your browser. None is ever
sent to us - with two exceptions, on Nairobi Pulse and the feedback board: the
random code your browser keeps so that one phone has one vote, which goes with
each vote and is stored only in a scrambled form (see [Pulse](#pulse) and
[feedback](#feedback) below).

The search index is downloaded once and searched on your device, so what you
search for stays on your phone.

## The newsletter {: #newsletter }

**Nothing on this site requires an email address.** Every issue of the
newsletter is published here as a web page and carried in the feed, so you can
read all of it without subscribing to anything.

If you do subscribe, this is the whole of it:

<!-- {% if NEWSLETTER_LIVE %} -->

- **Where it is kept.** Your email address is kept in this site's own
  database - the same one lost and found uses, in London - with the date you
  joined and the page you signed up on. Resend, the service that delivers the
  emails, is given it to do that and nothing else, and keeps a record of each
  email it delivers under
  [its own privacy policy](https://resend.com/legal/privacy-policy).
- **Nothing until you confirm.** Anyone can type anyone's address, so the
  only email sent to a new one asks its owner to confirm it. An address nobody
  confirms is deleted after thirty days.
- **No tracking.** The emails carry no tracking pixel and no rewritten links:
  nothing reports back whether you opened one or what you clicked. We know an
  email was delivered, bounced or marked as spam, because Resend says so.
- **Leaving.** Every email has an unsubscribe link at its foot, and your mail
  app's own Unsubscribe button works too. Either takes you off at once. The
  address is then kept, marked as having left, only so that nobody but you can
  ever put it back on the list. [Write to us](/contact) and it is erased
  entirely. An address that bounces, or that marks an issue as spam, is taken
  off the same way.
- It is never sold, rented, published, or passed to anyone for their own use.
- We do not need and do not ask for your name, your phone number or anything
  else. An email address is enough to send an email.

<!-- {% else %} -->

- Your email address is held by {{ NEWSLETTER_PROVIDER }}, and is used to send
  you the monthly newsletter. Nothing else.
- It is never sold, rented, published, or passed to anyone for their own use.
- Every issue carries a way to unsubscribe, and unsubscribing removes you.
- We do not need and do not ask for your name, your phone number or anything
  else. An email address is enough to send an email.

<!-- {% endif %} -->

If you would rather read it without being on a list at all, that is what
[the archive](/newsletter) and [the feed](/feed.xml) are for.

## Notifications {: #notifications }

You can ask this site to send notifications to your phone or computer - a new
guide, something on this week, a new Pulse question, a fee or rule that
changed, something new on the site - from [the notifications page](/notifications), from the
installed app, or from a line at the end of some guides and on the events page.
That line turns on only the one thing it names. Nothing is sent unless you turn them on, and your browser
asks you first.

- **What is kept.** What your browser gives us to reach it: an address at its
  notification service and the keys to lock each message so only your device
  can read it. With it, the topics you chose, whether it is a phone or a
  computer, whether you have the installed app, and the date.
  No name, no email, no phone number, and nothing about what you read. It is
  kept in the same database as lost and found, in London.
- **Who delivers them.** The notification service your browser uses -
  Google's for Chrome and Android, Apple's on an iPhone, Mozilla's for
  Firefox, Microsoft's for Edge - carries each message to your device. It is
  encrypted to your device, so the service cannot read it. Each service
  applies its own privacy policy to delivering it.
- **What we count.** How many notifications were delivered to the services,
  and how many were tapped - by which notification and in which hour, not by
  whom. We use the totals to choose what to send and when.
- **Turning them off.** On [the notifications page](/notifications), or in
  your browser's or phone's settings. Turning them off on the page deletes
  what was kept at once; turning them off in your settings deletes it the
  next time we send, when your browser's service tells us so.
- **Who gets them.** Readers who chose the topic. Now and then one goes to
  everyone who has the installed app and has notifications on, whichever
  topics they chose.
- A person reads and sends every notification; none goes out on its own.
  They are sent rarely. They are never
  sold, never sent for an advertiser, and always link to a page on this site.

## Lost and found {: #lost-and-found }

[Lost and found](/lost-and-found) is the one part of this site that stores
what you send it, so this is exactly what happens to it.

**What is public.** A listing's description - what the item is, roughly where
and when - is shown to everyone, because that is the point of it. Listings
that carry a long run of digits, an email address or a link are refused, so a
card, account or phone number cannot end up in public by mistake.

**What is private.** The name, phone number and email you leave are never
shown on a listing and are never returned by anything a visitor can request.
They are shown to one person: whoever you reply to, or whoever replies to you,
through the private link that comes with every listing. If an item is held by
a mall, a station or a business, your reply goes to that place's staff.

**Where it is kept.** In a database used only for this - Google Cloud
Firestore, in Google's London region - reached only by this site's own server
code, never directly from your browser. Google holds it on this site's
behalf. It is not sold,
shared, or used for anything but getting things back to their owners.

**How long.** A listing closes by itself after {{ LOSTFOUND.limits.itemDays }}
days ({{ LOSTFOUND.limits.placeItemDays }} for items held by a place), or
sooner if you close it. Thirty days after a listing ends, the contact details
on it are erased; replies lose theirs after ninety days. To have something
removed sooner, close it from your private link or
[ask us](/contact).

**Your private link is the key.** There are no accounts. Whoever holds the
link can read the replies to your listing and close it, so do not share it.

**Places.** A mall, a station or a business that [lists itself](/lost-and-found/join)
gets a public page with its name, kind, area, address, hours, where to
collect and any desk contact it chooses to show, and the items it logs. The
name, phone and email of the person who joins are private: we use them to
check the place is theirs and to send its portal link, and never show them.
Nothing a place logs is public until a person has checked the place. If a
place is turned down, what it logged is never published, and the name, phone
and email left with it are erased thirty days later. A place can ask for its
page to be taken down at any time.

**Abuse.** To limit spam, the site keeps a scrambled code derived from your
connection - not your IP address, and changed every day - to count how many
listings and replies come from one place in an hour. Listings reported three
times are taken down until someone looks at them.

**Email.** If email is set up, a short notice is sent when someone replies to
your listing, through an email delivery service acting for this site. It
carries no contact details of the other person - those are only on your
private page.

This follows Kenya's Data Protection Act, 2019: the data is
collected for one purpose, kept no longer than that purpose needs, and you can
ask for it to be corrected or deleted.

## Events you send us {: #events }

Organisers can send an event for the [events calendar](/events) from
[the event form](/events/submit). This is what happens to it.

**What is public.** Nothing, until a person has checked it. Once approved, the
event's name, dates, time, venue, area, organiser, price, link and description
are published on the events page, because that is the point of sending it -
and the poster, if you sent one and it is approved with the event. A poster
is made smaller on your device before it is sent, and only the person who
checks the event sees it until then.

**Pictures we add.** For an event listed without a poster, we may show the
picture its organiser published for it, on their own site or the ticket page,
with a link back to where it came from. It stays theirs. If it is yours and
you want it changed or taken down, [ask us](/contact) and it goes.

**What is private.** The name, email and phone you leave are for checking the
event and for telling you whether it was listed. They are never shown on the
site, and only the site's owner sees them.

**Where it is kept.** In the same database as lost and found, described above,
until the decision; an approved event then becomes part of the events
calendar, which is a file in this site's own code.

**How long.** Thirty days after your event is approved or turned down, your
name, email and phone on it are erased, and so is the poster of an event that
was turned down. To have them removed sooner, or the
event taken down, [ask us](/contact).

**Email.** If email is set up, you are sent a note that the event arrived, and
another when it is listed or cannot be, through the same email delivery
service as lost and found.

**Adding events to your calendar.** Add to calendar on the events page
hands the event to the calendar you choose: Google Calendar and Outlook
open their own pages with the event filled in, so Google or Microsoft see
that event and your choice, under their own privacy notices; a calendar
file is made on your device and sent nowhere. Subscribing to every event
means your calendar app asks this site for the list from time to time, as
any calendar subscription does. We count which option was chosen and the
broad kind of device - added to the day's totals, nothing about you - and
your browser keeps a note on this device of the events you added, the
calendar you asked it to remember and whether you subscribed, so the
button can say "Added".

## Nairobi Pulse {: #pulse }

[Nairobi Pulse](/pulse) asks questions about the city and shows, on a map, how
each constituency answers. Only people in Nairobi can vote, and this is
exactly what voting involves.

**Being asked.** Readers whose connection looks like it is in Nairobi
are asked a question now and then on any page of the site - after a while of
reading, and as they leave - in a card at the bottom of the screen that one tap
closes, and "Don't ask me again" stops for sixty days. To decide whether to
ask, the site asks its host, Vercel, which country, region and town your
connection appears to be in. That answer is used for the decision and is not
stored; your browser keeps only the decision, for a few hours. It is a guess
about the connection, not your location, which is why a vote still needs the
check below.

**What is counted about the asking.** When a question card closes it reports
what opened it - a while of reading, leaving, the back button - and what came
of it: answered, and how many questions; closed; "not now"; never again; and
whether the location check below was asked and how it went. The "Was this
guide useful?" prompt under a guide reports the same way: shown, answered or
not, and the score. Each report is added to a count for the day and thrown
away. It carries nothing about you, your connection or the page you were on.
(A score also goes to Google Analytics with the guide it was for, which is how
each guide's score is worked out.) The "Buy me a coffee" links are counted the
same way: which one was seen and which was pressed, added to the day's totals,
nothing about who. Whether anyone paid is known only to Buy Me a Coffee, under
[its own privacy policy](https://buymeacoffee.com/privacy-policy).

**Installing the site as an app** is counted the same way: when the card that
offers it comes on screen, whether you said yes, no or "not now", whether your
browser reported the app installed, and, once installed, that the app was
opened (once a visit). Each count carries only the broad kind of device -
Android, iPhone or iPad, computer - and nothing about you.

**Your location, once.** Before your first vote your browser asks whether this
site may know where your phone is. If you allow it, the position - rounded to
about a hundred metres before it leaves the phone - is checked against the
outlines of Nairobi's 17 constituencies, and what comes back is the name of
your constituency. The position itself is not stored, not logged and not passed on.
Your browser keeps the answer, signed so it cannot be edited, for
{{ PULSE.passDays }} days; then it asks again. If you would rather not share
your location, you can choose your constituency from a list instead: then only
the constituency you chose is kept, the same way, and your votes are counted as
self-reported. Either way, only connections from Kenya can vote.

**Your vote.** Stored with the question, the answer, the constituency, whether
you shared a location or chose the constituency yourself, and when you voted. Your browser keeps a random code so that a second vote from the
same phone is a change rather than a new vote; what is stored is a scrambled
form of that code, which cannot be turned back into it and is not linked to
you, your phone number or anything else. There are no accounts and no names.

**What is public.** Totals only: how many votes each answer has, across the
city and in each constituency. A constituency's answers are shown only once it has
{{ PULSE.minDistrictVotes }} votes, so a constituency where a handful of people voted
cannot be read as their answers. No single vote is ever shown, to the public
or to the site's owner.

**Where it is kept, and how long.** In the same database as lost and found,
described above. Individual votes are deleted {{ PULSE.keepVotesDays }} days
after a question closes; the totals stay, because they are the result.

**Abuse.** Location checks are limited per connection per hour, counted with the
same daily-scrambled code lost and found uses - not your IP address. A
connection that appears to come from outside Kenya is refused.

## Feedback and ideas {: #feedback }

Anyone can [send feedback](/feedback/new) - a problem, an idea, or a guide that
is wrong or out of date - and see on [the board](/feedback) what we have taken
on and where it stands. This is what happens to what you send.

**What is public.** Nothing, until a person has read it. If it belongs on the
board, its kind, a line saying what it is, the details and the page it is
about are published, often shortened or tidied first, with our reply and the
dates it moved. Problems and corrections are usually fixed without being
published. Long numbers and email addresses are refused in anything that may be
published.

**What is private.** The email you leave, if you leave one, is only for telling
you when your item moves - once each time - and is never shown on the site.
With a problem we also keep a rough description of your device, such as
"Android, Chrome, 393 wide", to help reproduce it; it is never published.
Only the site's owner sees either. A scrambled form of your connection's
address is kept for thirty days to stop floods, as on lost and found.

**Votes.** Your browser keeps a random code so that one phone or computer has
one vote on each idea. It is sent with a vote and stored only in a scrambled
form that cannot be turned back into the code. No account, and nothing about
who you are, is kept with a vote. Several browsers are several votes; the count
is a guide to what matters to readers, not an election.

**Where it is kept.** In the same database as lost and found, described above.

**How long.** Your email is erased {{ FEEDBACK.limits.keepEmailDays }} days after your item is done,
not being done, or joined to another that asks for the same thing. To have it
removed sooner, or an item taken down, [ask us](/contact).

**Email.** If email is set up, you are sent a note that your feedback arrived,
and one each time its status changes, through the same email delivery service
as lost and found.

## Your rights, and who is responsible {: #your-rights }

**Who.** All About Nairobi is run by {{ AUTHOR_NAME }}, who decides what
personal data this site collects and is responsible for it - the "data controller", in the language of
Kenya's Data Protection Act, 2019 and of the GDPR. Write to
[{{ CONTACT_EMAIL }}](mailto:{{ CONTACT_EMAIL }}) or use the
[contact page](/contact) about anything on this page.

**Why each thing is collected** - the legal basis for it:

- **Your consent**: Google Analytics, Clarity and personalised ads for readers
  in the EEA, the UK and Switzerland; the newsletter; the location check on
  Nairobi Pulse. You can withdraw consent at any time, and doing so does not
  undo what was lawful before.
- **Doing what you asked**: a lost and found listing or reply, an event you
  send.
- **Legitimate interests**: keeping the site working and safe - the hourly
  limits, reports of abuse, the request logs the host keeps, and fraud checks
  on ads - and, outside Europe, the analytics and ads described above.

**Your rights.** You can ask for a copy of what this site holds about you, to
have it corrected or erased, to restrict or object to how it is used, and to
have it in a form you can take elsewhere. Ask through the
[contact page](/contact); you will get an answer within a month. Most of what
is described here holds no name at all, so for some things there is nothing
to find. If you are not satisfied, you can complain to a data protection
authority: in Kenya the
[Office of the Data Protection Commissioner](https://www.odpc.go.ke), in the UK
the [Information Commissioner's Office](https://ico.org.uk/make-a-complaint/),
and in the European Union
[your country's authority](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en).

**Where it goes.** The site is served by Vercel, which keeps short request
logs, including IP addresses, to run and protect it. The database is in Google
Cloud's London region. Google, Microsoft, Vercel and Resend, each named above
for what it does, may handle data in the United States and elsewhere, under
the safeguards the law requires for such transfers, such as the EU's standard
contractual clauses and the EU-US Data Privacy Framework.

**Children.** The site is written for adults. Lost and found, the newsletter
and Nairobi Pulse are not meant for anyone under 16.

## Accuracy and liability

Everything here is provided in good faith and without warranty.

Kenyan fees, procedures and legal requirements change, sometimes without
announcement, and they vary between offices. The figures on this site carry
verification dates and expire on a schedule, which is the best a written guide
can do &mdash; but the counter is the authority, not this page.

**Nothing here is legal, tax, immigration or financial advice.** Statutes are
cited so you know what to look up and what to point at. Do not rely on this
site alone for a decision that matters. If the consequences are serious, pay a
professional.

We are not liable for losses arising from anything on this site, including
errors, omissions, or figures that were correct when written and are not
correct now.

## Independence

All About Nairobi is not affiliated with, endorsed by, or acting for the
Government of Kenya, Nairobi City County or any of their agencies &mdash;
including KRA, NSSF, the Social Health Authority, NTSA, the Directorate of
Immigration Services or the Business Registration Service.

Agency names and abbreviations are used descriptively, because those are the
names on the buildings.

## Copyright

Guides and glossary entries on this site may be quoted and shared with
attribution and a link. Statutes, official forms and government publications
referenced here remain the property of their publishers.
