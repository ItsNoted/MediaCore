import assert from "node:assert/strict";
import { test } from "node:test";
import { findOwnedTitle } from "../frontend/src/discover-ownership.mjs";
const lucky = {id: 99, title:"Lucky (2026)",year:2026,tvdbId:444,tmdbId:278624};
const lib = [lucky];
test("TMDB provider recognizes Sonarr title with year qualifier", () => {
  assert.equal(findOwnedTitle(lib, "tv", {id:278624,sourceKind:"tmdb-tv",tmdbId:278624,title:"Lucky",year:"2026"}),lucky);
});
test("TVMaze exact TVDB ID ignores differing titles", () => {
  assert.equal(findOwnedTitle(lib, "tv", {id:111,tvdbId:"444",title:"Alt",year:"2026"}),lucky);
});
test("identical numeric IDs from different namespaces never match", () => {
  assert.equal(findOwnedTitle(lib, "tv", {id:444,tmdbId:444,title:"Unrelated",year:2026}),undefined);
});
test("known conflicting identifiers are not overridden by title", () => {
  assert.equal(findOwnedTitle(lib, "tv", {tvdbId:445,title:"Lucky",year:2026}),undefined);
  assert.equal(findOwnedTitle(lib, "tv", {tvdbId:444,tmdbId:12,title:"Lucky",year:2026}),undefined);
});
test("unique exact title and year fallback when comparable IDs absent", () => {
  assert.equal(findOwnedTitle(lib,"tv",{title:"Lucky",year:"2026"}),lucky);
  assert.equal(findOwnedTitle(lib,"tv",{title:"Lucky",year:"2025"}),undefined);
  assert.equal(findOwnedTitle([lucky,{...lucky,id:100}],"tv",{title:"Lucky",year:"2026"}),undefined);
});
test("movie match stays in TMDB namespace", () => {
  const movie={id:2,tmdbId:"123",title:"Example",year:2018};
  assert.equal(findOwnedTitle([movie],"movie",{tmdbId:123,title:"Different"}),movie);
  assert.equal(findOwnedTitle([movie],"movie",{tmdbId:124,title:"Example",year:2018}),undefined);
});
test("Live library update changes an unowned card to owned", () => {
  const row={tmdbId:278624,title:"Lucky",year:"2026"};
  assert.equal(findOwnedTitle([],"tv",row),undefined);
  assert.equal(findOwnedTitle(lib,"tv",row),lucky);
});
