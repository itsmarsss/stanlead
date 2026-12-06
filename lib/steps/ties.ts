// How people show they worked together, when the goal's spec doesn't say (D34). Generic on
// purpose: StanLead finds people for any goal (a contractor, an investor, a podcast host), so no
// field's vocabulary is built in.
export const DEFAULT_TIES = ['interview OR podcast OR panel OR talk', '"worked with" OR partnered OR client OR collaborated'];
// The wave runs one query per tie (step 4), so the spec keeps at most this many.
export const MAX_TIES = 2;
