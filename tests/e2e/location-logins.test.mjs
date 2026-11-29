import { check, client, newShop, run, suite } from "./lib.mjs";

// Every location has its own login. The owner moves between locations freely;
// anyone else needs the other location's login to open it.

suite("Location logins", async () => {
  const { c: owner } = await newShop("LocLogins");
  const main = (await owner.ok("GET", "/api/locations")).items[0];
  const mail = (k) => `${k}-${run}@example.test`;

  console.log("\n# add a location with its login");
  const branch = (
    await owner.ok("POST", "/api/locations", { name: "Branch", login: { email: mail("branch"), password: "Branch1234" } })
  ).location;
  check("location is created with its login", branch.loginEmail === mail("branch"), branch);
  const listed = (await owner.ok("GET", "/api/locations")).items;
  check("location list shows each login", listed.find((l) => l.id === branch.id)?.loginEmail === mail("branch") && listed.find((l) => l.id === main.id)?.loginEmail === null, listed);
  const noPw = await owner.post("/api/locations", { name: "No password", login: { email: mail("nopw") } });
  check("a new login needs a password", noPw.status === 400, noPw.json);
  const taken = await owner.post("/api/locations", { name: "Taken", login: { email: mail("loclogins"), password: "Taken1234" } });
  check("a login can't reuse another account's email", taken.status === 409 || taken.status === 400, taken.json);
  check("a failed add leaves no location behind", !(await owner.ok("GET", "/api/locations")).items.some((l) => l.name === "Taken" || l.name === "No password"));

  console.log("\n# set a login for an existing location");
  await owner.ok("PUT", `/api/locations/${main.id}/login`, { email: mail("main"), password: "Main12345" });
  check("existing location gets a login", (await owner.ok("GET", "/api/locations")).items.find((l) => l.id === main.id).loginEmail === mail("main"));

  console.log("\n# signing in with a location login");
  const B = client("branch");
  const bs = await B.ok("POST", "/api/auth/login", { email: mail("branch"), password: "Branch1234" });
  check("opens that location only, as a Manager", bs.activeLocationId === branch.id && bs.locations.length === 1 && bs.role === "Manager", bs);
  check("can't manage settings", !bs.permissions.includes("settings.manage"));
  const sneak = await B.post("/api/auth/switch-location", { locationId: main.id });
  check("can't switch to another location without its login", sneak.status === 403 || sneak.status === 401, sneak.json);
  const sw = (await B.ok("GET", "/api/locations/switchable")).items;
  check("switcher lists other locations as needing a login", sw.find((l) => l.id === main.id)?.needsLogin === true && sw.find((l) => l.id === branch.id)?.needsLogin === false, sw);
  const setOther = await B.put(`/api/locations/${main.id}/login`, { email: mail("hijack"), password: "Hijack1234" });
  check("a manager can't change location logins", setOther.status === 403, setOther.json);

  const wrong = await B.post("/api/auth/location-login", { locationId: main.id, email: mail("main"), password: "WrongPass1" });
  check("wrong password is refused", wrong.status === 401, wrong.json);
  const mismatched = await B.post("/api/auth/location-login", { locationId: main.id, email: mail("branch"), password: "Branch1234" });
  check("one location's login can't open another location", mismatched.status === 403, mismatched.json);
  const oldRefresh = B.cookies.get("rims_refresh") ?? [...B.cookies.entries()].find(([k]) => k.includes("refresh"))?.[1];
  const moved = await B.ok("POST", "/api/auth/location-login", { locationId: main.id, email: mail("main"), password: "Main12345" });
  check("the right login opens the other location", moved.activeLocationId === main.id && moved.user.email === mail("main"), moved);
  if (oldRefresh) {
    const stale = client("stale");
    const name = [...B.cookies.keys()].find((k) => k.includes("refresh"));
    stale.cookies.set(name, oldRefresh);
    const r = await stale.post("/api/auth/refresh", {});
    check("the previous login is signed out", r.status === 401, r.json);
  }

  console.log("\n# the owner moves freely");
  const ownSw = (await owner.ok("GET", "/api/locations/switchable")).items;
  check("owner needs no location login", ownSw.length === 2 && ownSw.every((l) => !l.needsLogin), ownSw);
  const ownMove = await owner.ok("POST", "/api/auth/switch-location", { locationId: branch.id });
  check("owner switches without a password", ownMove.activeLocationId === branch.id, ownMove);
  const ownerLocLogin = await client("owner2").post("/api/auth/location-login", { locationId: branch.id, email: mail("loclogins"), password: "Passw0rd123" });
  check("owner's own login also opens any location", ownerLocLogin.status === 200 && ownerLocLogin.json.activeLocationId === branch.id, ownerLocLogin.json);

  console.log("\n# staff assigned to several locations");
  const roles = await owner.ok("GET", "/api/roles");
  const manager = (Array.isArray(roles) ? roles : roles.items).find((r) => r.name === "Manager");
  await owner.ok("POST", "/api/staff", {
    name: "Two Shops",
    email: mail("two"),
    password: "TwoShops12",
    assignments: [main, branch].map((l) => ({ locationId: l.id, roleId: manager.id })),
    sendWelcomeEmail: false,
  });
  const T = client("two");
  await T.ok("POST", "/api/auth/login", { email: mail("two"), password: "TwoShops12" });
  const tsw = (await T.ok("GET", "/api/locations/switchable")).items;
  check("assigned locations need no login", tsw.every((l) => !l.needsLogin), tsw);
  const third = (await owner.ok("POST", "/api/locations", { name: "Third", login: { email: mail("third"), password: "Third12345" } })).location;
  const tsw2 = (await T.ok("GET", "/api/locations/switchable")).items;
  check("an unassigned location needs its login", tsw2.find((l) => l.id === third.id)?.needsLogin === true, tsw2);

  console.log("\n# staff list and password changes");
  const staff = (await owner.ok("GET", "/api/staff")).items;
  check("location logins stay out of the staff list", staff.every((u) => !u.email.startsWith("branch-") && !u.email.startsWith("main-")), staff.map((u) => u.email));
  await owner.ok("PUT", `/api/locations/${branch.id}/login`, { email: mail("branch"), password: "NewBranch12" });
  const oldPw = await client("x").post("/api/auth/login", { email: mail("branch"), password: "Branch1234" });
  check("the old password stops working", oldPw.status === 401, oldPw.json);
  const newPw = await client("y").post("/api/auth/login", { email: mail("branch"), password: "NewBranch12" });
  check("the new password works", newPw.status === 200 && newPw.json.activeLocationId === branch.id, newPw.json);
  await owner.ok("PUT", `/api/locations/${branch.id}/login`, { email: mail("branch2") });
  const renamed = await client("z").post("/api/auth/login", { email: mail("branch2"), password: "NewBranch12" });
  check("changing only the email keeps the password", renamed.status === 200, renamed.json);
});
