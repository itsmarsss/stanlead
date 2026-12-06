import { describe, expect, it } from "vitest";
import { profilePhoto, profilePhotoFor, profileSlug, rememberProfilePhoto } from "./profile-photos";
import { PeopleIndex } from "./people";
import { emptySnapshot } from "./testing/ctx";

const PHOTO = "https://media.licdn.com/dms/image/v2/D4D03AQFYKA/profile-displayphoto-shrink_200_200/0/1?e=1&v=beta&t=x";

describe("LinkedIn profile photos from search results", () => {
  it("keeps only a profile result's own profile photo", () => {
    expect(profileSlug("https://www.linkedin.com/in/JohnGHu/")).toBe("linkedin.com/in/johnghu");
    expect(profilePhoto("https://linkedin.com/in/johnghu", PHOTO)).toBe(PHOTO);
    // A post's image is someone else's (a video thumbnail, a feed image): never a face for the poster.
    expect(profilePhoto("https://www.linkedin.com/posts/nyse_the-next-billion-activity-1", PHOTO)).toBeUndefined();
    expect(profilePhoto("https://linkedin.com/in/johnghu", "https://media.licdn.com/dms/image/v2/X/feedshare-shrink_800/0/1")).toBeUndefined();
    expect(profilePhoto("https://linkedin.com/in/johnghu", "https://example.com/me.jpg")).toBeUndefined();
  });

  it("a person met through that profile url gets the photo; one with a photo keeps theirs", () => {
    rememberProfilePhoto("https://linkedin.com/in/rpatel8457", PHOTO);
    expect(profilePhotoFor("https://www.linkedin.com/in/rpatel8457/")).toBe(PHOTO);
    const snap = emptySnapshot({ name: "Kenny Wu", about: "", links: [] }, "goal");
    const ix = new PeopleIndex(snap);
    const { id } = ix.add({ mid: "m1", name: "Ricky Patel", org: "Stan", url: "https://www.linkedin.com/in/rpatel8457", quote: "Ricky Patel - Head of Engineering - Stan" });
    expect(snap.people[id].photoUrl).toBe(PHOTO);
    snap.people[id].photoUrl = "https://media.licdn.com/dms/image/v2/OWN/profile-displayphoto-shrink_100_100/0/1";
    ix.add({ mid: "m2", name: "Ricky Patel", org: "Stan", url: "https://www.linkedin.com/in/rpatel8457", quote: "q" });
    expect(snap.people[id].photoUrl).toContain("/OWN/");
  });
});
