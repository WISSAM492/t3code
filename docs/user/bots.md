# Bots

Bots are assistants that live beside your coding projects: each one has its own name and mascot, its own instructions, a folder of notes and skills, and routines that message it on a schedule. They run on any provider you use in T3 Code.

## Start

1. Click the **Bots** button at the bottom of the sidebar (on a phone, open `/bots`). **Code** takes you back.
2. Choose **+**, then pick a name, mascot, color, provider and model, and write the bot's instructions. Your first bot becomes the **Main bot**, pinned above the others.
3. Send a message. Each bot keeps its latest conversation open; **New chat** starts a fresh one.

Bots and their chats do not appear in the coding sidebar, command palette or project pickers.

## Instructions

- **Add to agent prompt** keeps the provider's own system prompt and adds yours. T3 Code's guidance for coding agents (delegation, pull requests, tools) is included.
- **Replace agent prompt** uses yours alone where the provider allows it (Claude). Other providers keep their base prompt, so replacing leaves out T3 Code's guidance and puts yours first.
- **Include T3 Code's instructions** overrides either default.

Changing the instructions applies from the bot's next turn. Pi cannot take a bot's instructions yet.

## The bot's profile

Open it from the bot's name at the top of the chat.

- **Library** — the bot's folder, under `bots/` in T3 Code's data folder. Browse it, read files and add notes the bot can use.
- **Computer** — whether the bot is working, which provider and model it uses, and a link to the full thread with tool activity.
- **Routines** — hourly, daily, or weekly messages that run as [scheduled tasks](./project-settings.md#scheduled-tasks-and-webhooks) in the bot's chat, with a **Run now** button on each routine.
- **Skills** — skills in the bot's `.agents/skills` folder; tap any skill to view or edit its `SKILL.md`.
- **Notifications** — mute one bot without changing your other notification settings.

If a bot needs an approval, an answer, or a secret, you can respond inline right in its chat.

Deleting a bot deletes its conversations; the files in its folder stay on disk.
