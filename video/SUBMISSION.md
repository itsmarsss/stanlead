# StanLead: submission copy

Paste-ready. Real numbers only (four live runs): 215 pages read, 9 links verified, 29 of 38 proposed links rejected.

---

## 1. Devpost elevator pitch

StanLead finds who can say yes, shows which friend can introduce you, and writes what to say. Every public link is checked against its source, and a friend vouches by voice.

---

## 2. Devpost description

### Inspiration

Ask a creator who she knows at a brand and she goes blank. Show her a face and she knows at once. Most first brand deals come through someone you already know, yet most people send a cold DM that gets read and never answered. We wanted a tool that starts from recognition, not a contact import, and never invents a connection.

### What it does

You give StanLead a goal and one link (your Stan Store, a GitHub, a site or just your name). It reads who you are and how you write, then:

- **Pick who you want to reach.** Three named people who can say yes, each with a public source and a fit score. Stale facts get flagged.
- **See who can introduce you.** It maps the people around each target from public pages and search results. You tap the ones you know; only they become paths.
- **Get things to talk about.** Talking points from verified hooks, plus the ask in your own voice. You send it yourself.

**The honesty gate.** The AI proposes every link; code decides. The quote must be on the cited page, with both full names near it. Failures are listed with a reason, never drawn. Across four live runs, StanLead read 215 pages, verified 9 links and rejected 29 of the 38 its own model proposed.

**Path Card.** Your friend opens it on any phone, picks how to help, and vouches with a short voice note that travels with the sources.

**Text StanLead.** No app needed: text a goal, reply with who you know, and the path and Path Card come back as texts. Or ask in chat, on the web or in the Chrome extension.

**Built on Stan.** It learns what you sell and how you write from your Stan Store, and the card's next step is booking a call on your Stan page.

### How we built it

One Next.js (TypeScript) server runs eight steps, each with a time limit, streamed over Server-Sent Events. Models run through OpenRouter, with web search and page reads, all cached in SQLite so runs replay exactly. The honesty gate is plain, tested code every link must pass before it's shown; a second check flags invented claims in messages. Text StanLead runs the same pipeline over iMessage.

### Challenges

Live pages are messy: namesakes, a misspelled surname in a transcript, a team roster that looked like friendships. Each miss became a rule in the gate.

### Accomplishments

The gate rejects more than it keeps, and shows you what it threw out.

### What we learned

Recognition beats recall. And trust comes from showing your rejects, not from sounding sure.

### What's next

With your permission, reading your collaborations through the creator platforms' official APIs, and putting a clip beside the voice note on the Path Card.

---

## 3. Built with

nextjs, typescript, react, node.js, sqlite, better-sqlite3, server-sent-events, openrouter, llm, web-search, jina, exa, imessage, bluebubbles, chrome-extension, docker, railway, stan

---

## 4. YouTube

**Title**

StanLead: reach anyone through people you already know

**Description**

Your first brand deal is one friend away. StanLead finds that friend.

Give StanLead a goal and your Stan Store link. It finds three people who can say yes, maps who around them you already know, and writes the ask in your voice. Every public link the AI proposes is checked in code against the page it cites; what fails is rejected and listed, never drawn. Across four live runs, StanLead read 215 pages, verified 9 links and rejected 29 of the 38 its model proposed.

Your friend vouches by voice on a Path Card, and the brand books a call on your Stan page. No app needed: you can also just text it.

Built at HackAI 3.0 in Toronto by Kenny and Timothy.

Code: https://github.com/itsmarsss/hackaistan3.0

Music: 'Born Of The Sky' by Scott Buckley – released under CC-BY 4.0. www.scottbuckley.com.au

---

## 5. Build in Public: final post

Our AI proposed 38 links between people. We threw out 29.

That's the part of StanLead we're proudest of.

This weekend at HackAI 3.0 in Toronto, we built a tool that lets you reach people through people you already know. Give it a goal and your Stan link, and it:

1. finds who can say yes
2. shows who around them you already know
3. writes what to say, in your voice

The AI does the research. Code is the referee: every link has to be backed by a quote on a real page, with both full names near it. If it can't prove it, it rejects it and shows you why.

Across four live runs: 215 pages read, 9 links verified.

Then your friend vouches by voice on a Path Card, and the brand books a call on your Stan page. Or skip the app and just text it.

Built by Kenny and Timothy.
github.com/itsmarsss/hackaistan3.0
