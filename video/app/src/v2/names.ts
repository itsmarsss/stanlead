// Names-on-screen shim for v2: re-exports the story module (src/story/run.ts), so every agent
// shows the same fictional fixture names and brand renames. displayName() takes a person id
// ("maya-lee") or a full name; brand() renames fixture strings; initials() for avatars.
export { FULL_NAMES, displayName, initials, brand } from "../story/run";
