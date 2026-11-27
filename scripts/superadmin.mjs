#!/usr/bin/env node
/**
 * Super Admin maintenance for Shri Padhmam ERP.
 *
 *   pnpm superadmin list
 *   pnpm superadmin create --email admin@company.com [--first Ravi] [--last Kumar] [--code EMP0001]
 *   pnpm superadmin reset-password --email admin@company.com
 *   pnpm superadmin remove            (asks you to confirm; add --yes to skip)
 *
 * The system has exactly ONE Super Admin. "create" refuses when one already exists
 * and shows who it is. If the email belongs to an existing (non-admin) user, that
 * user is promoted, reactivated, unlocked and given a new password.
 * "remove" deletes the Super Admin account so a new one can be created.
 *
 * Passwords: you are asked to type one (hidden). Leave it blank to get a generated
 * temporary password, which must be changed at first sign-in. `--password` also
 * works but leaves the password in your shell history.
 *
 * Reads MONGODB_URI / MONGODB_DB from .env.local (via `node --env-file-if-exists`).
 */
import { randomBytes, scrypt } from "node:crypto";
import { stdin, stdout } from "node:process";
import readline from "node:readline";

import { MongoClient } from "mongodb";

// ---------- arguments ----------
const [command, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i += 1) {
  const key = rest[i];
  if (!key?.startsWith("--")) continue;
  const value = rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[(i += 1)] : "true";
  args[key.slice(2)] = value;
}

function usage(message) {
  if (message) console.error(`\n  ${message}`);
  console.error(`
  Usage:
    pnpm superadmin list
    pnpm superadmin create --email <email> [--first <name>] [--last <name>] [--code <employee code>]
    pnpm superadmin reset-password --email <email>
    pnpm superadmin remove [--yes]
`);
  process.exit(1);
}

// ---------- password helpers (same format as src/server/crypto.ts) ----------
function scryptAsync(password, salt) {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))));
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize("NFKC"), salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

function temporaryPassword() {
  const pick = (chars) => chars[randomBytes(1)[0] % chars.length];
  const body = Array.from({ length: 8 }, () => pick("abcdefghjkmnpqrstuvwxyz23456789")).join("");
  return `${pick("ABCDEFGHJKLMNPQRSTUVWXYZ")}${body}${pick("23456789")}${pick("#@$%&*")}Aa1`;
}

/** Super Admin passwords always follow the Strong policy, whatever the organisation policy is. */
function passwordProblem(p) {
  if (p.length < 12) return "at least 12 characters";
  if (p.length > 128) return "at most 128 characters";
  if (!/[A-Z]/.test(p)) return "an uppercase letter";
  if (!/[a-z]/.test(p)) return "a lowercase letter";
  if (!/[0-9]/.test(p)) return "a number";
  if (!/[^A-Za-z0-9]/.test(p)) return "a symbol";
  return null;
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: stdin, output: stdout, terminal: true });
    rl._writeToOutput = (text) => {
      if (text.includes(question)) stdout.write(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      stdout.write("\n");
      resolve(answer);
    });
  });
}

/** Returns { password, temporary }. */
async function choosePassword() {
  if (args.password && args.password !== "true") {
    const problem = passwordProblem(args.password);
    if (problem) usage(`The password needs ${problem}.`);
    return { password: args.password, temporary: false };
  }
  if (!stdin.isTTY) return { password: temporaryPassword(), temporary: true };
  for (;;) {
    const first = await askHidden("  New password (leave blank to generate a temporary one): ");
    if (!first) return { password: temporaryPassword(), temporary: true };
    const problem = passwordProblem(first);
    if (problem) {
      console.error(`  The password needs ${problem}. Try again.`);
      continue;
    }
    const again = await askHidden("  Type it again: ");
    if (again === first) return { password: first, temporary: false };
    console.error("  The passwords did not match. Try again.");
  }
}

const publicId = (prefix) => `${prefix}_${randomBytes(12).toString("base64url")}`;
const isEmail = (v) => typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

// ---------- database ----------
const uri = process.env.MONGODB_URI;
if (!uri) usage("MONGODB_URI is not set. Put it in .env.local (see .env.example).");
if (!["list", "create", "reset-password", "remove"].includes(command)) usage(command ? `Unknown command "${command}".` : undefined);

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15_000 });

async function superAdminRole(db) {
  const roles = db.collection("roles");
  let role = await roles.findOne({ isSuperAdmin: true });
  if (!role) {
    const now = new Date();
    role = { publicId: "role_superadmin", slug: "super_admin", name: "Super Admin", description: "Full access to every module.", isSystem: true, isSuperAdmin: true, status: "ACTIVE", permissions: [], createdAt: now, updatedAt: now };
    await roles.insertOne(role);
    console.log("  Created the Super Admin role.");
  } else if (role.status !== "ACTIVE") {
    await roles.updateOne({ publicId: role.publicId }, { $set: { status: "ACTIVE", updatedAt: new Date() } });
  }
  return role;
}

async function homeBranch(db) {
  const branches = db.collection("branches");
  const branch = (await branches.findOne({ isHeadOffice: true, status: "ACTIVE" })) ?? (await branches.findOne({ status: "ACTIVE" }));
  if (branch) return branch;
  const now = new Date();
  const created = { publicId: "brn_ho000000", code: "HO", name: "Head Office", type: "HEAD_OFFICE", isHeadOffice: true, gst: null, address: null, email: null, phone: null, city: null, state: null, status: "ACTIVE", createdAt: now, updatedAt: now };
  await branches.insertOne(created);
  console.log("  Created a Head Office branch.");
  return created;
}

async function audit(db, action, user, summary) {
  await db.collection("audit_logs").insertOne({ action, actorPublicId: null, actorName: "superadmin script", actorEmail: null, entityType: "User", entityPublicId: user.publicId, summary, ipAddress: null, createdAt: new Date() });
}

function printCredentials(email, { password, temporary }) {
  console.log(`\n  Sign in with: ${email}`);
  if (temporary) console.log(`  Temporary password: ${password}\n  (You will be asked to change it after signing in.)`);
  else console.log("  Password: the one you typed.");
  console.log("");
}

/** Every user holding a Super Admin role (normally zero or one). */
async function superAdmins(db) {
  const roleIds = (await db.collection("roles").find({ isSuperAdmin: true }).toArray()).map((r) => r.publicId);
  return db.collection("users").find({ rolePublicId: { $in: roleIds } }).sort({ createdAt: 1 }).toArray();
}

function describe(u) {
  const locked = u.lockedUntil && new Date(u.lockedUntil) > new Date() ? " · LOCKED" : "";
  return `${u.email}  (${u.firstName} ${u.lastName}, ${u.employeeCode}) · ${u.status}${locked}${u.mustChangePassword ? " · must change password" : ""}`;
}

async function list(db) {
  const users = await superAdmins(db);
  if (!users.length) return console.log("  No Super Admin yet. Create it with: pnpm superadmin create --email <email>");
  if (users.length === 1) return console.log(`  Super Admin: ${describe(users[0])}`);
  console.log(`  ${users.length} Super Admin accounts — only one is allowed. Run "pnpm superadmin remove" and create one again:`);
  for (const u of users) console.log(`  - ${describe(u)}`);
}

async function create(db) {
  const email = String(args.email ?? "").trim().toLowerCase();
  if (!isEmail(email)) usage("Give a valid --email.");
  const current = await superAdmins(db);
  if (current.length) {
    console.log(`\n  A Super Admin already exists — only one is allowed.`);
    for (const u of current) console.log(`  - ${describe(u)}`);
    console.log(`\n  To change its password:   pnpm superadmin reset-password --email ${current[0].email}`);
    console.log("  To replace it:            pnpm superadmin remove   (then run create again)\n");
    process.exitCode = 1;
    return;
  }
  const users = db.collection("users");
  const role = await superAdminRole(db);
  const existing = await users.findOne({ email });
  const secret = await choosePassword();
  const passwordHash = await hashPassword(secret.password);
  const now = new Date();

  if (existing) {
    await users.updateOne(
      { publicId: existing.publicId },
      { $set: { rolePublicId: role.publicId, status: "ACTIVE", passwordHash, mustChangePassword: secret.temporary, failedLoginCount: 0, lockedUntil: null, updatedAt: now } },
    );
    await db.collection("sessions").deleteMany({ userPublicId: existing.publicId });
    await audit(db, "UPDATE", existing, `Made ${email} a Super Admin and reset the password (script)`);
    console.log(`\n  ${email} already existed — it is now an active Super Admin with a new password.`);
    return printCredentials(email, secret);
  }

  let code = String(args.code ?? "").trim().toUpperCase();
  if (!code) {
    for (let n = 1; ; n += 1) {
      code = `SADMIN${String(n).padStart(2, "0")}`;
      if (!(await users.findOne({ employeeCode: code }))) break;
    }
  } else if (await users.findOne({ employeeCode: code })) {
    usage(`Employee code ${code} is already used by another user.`);
  }
  const branch = await homeBranch(db);
  const user = {
    publicId: publicId("usr"),
    employeeCode: code,
    firstName: String(args.first ?? "System").trim() || "System",
    lastName: String(args.last ?? "Administrator").trim() || "Administrator",
    email,
    phone: null,
    joinDate: null,
    passwordHash,
    mustChangePassword: secret.temporary,
    status: "ACTIVE",
    rolePublicId: role.publicId,
    branchPublicId: branch.publicId,
    avatarFileId: null,
    lastLoginAt: null,
    failedLoginCount: 0,
    lockedUntil: null,
    createdAt: now,
    updatedAt: now,
  };
  await users.insertOne(user);
  await audit(db, "CREATE", user, `Created Super Admin ${email} (script)`);
  console.log(`\n  Created Super Admin ${email} (${code}, branch ${branch.name}).`);
  printCredentials(email, secret);
}

async function resetPassword(db) {
  const email = String(args.email ?? "").trim().toLowerCase();
  if (!isEmail(email)) usage("Give a valid --email.");
  const user = await db.collection("users").findOne({ email });
  if (!user) usage(`No user with email ${email}. Use "create" instead.`);
  const secret = await choosePassword();
  await db.collection("users").updateOne(
    { publicId: user.publicId },
    { $set: { passwordHash: await hashPassword(secret.password), mustChangePassword: secret.temporary, failedLoginCount: 0, lockedUntil: null, updatedAt: new Date() } },
  );
  await db.collection("sessions").deleteMany({ userPublicId: user.publicId });
  await audit(db, "PASSWORD_RESET_COMPLETED", user, `Password reset for ${email} (script)`);
  console.log(`\n  Password reset for ${email}. Their other sessions were signed out.`);
  if (user.status !== "ACTIVE") console.log("  Note: this account is INACTIVE. A Super Admin can reactivate it from Administration → Users.");
  printCredentials(email, secret);
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: stdin, output: stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/** Deletes the Super Admin account(s) and their sessions, so a new one can be created. */
async function remove(db) {
  const current = await superAdmins(db);
  if (!current.length) return console.log("  There is no Super Admin to remove.");
  console.log(`\n  This will permanently delete:`);
  for (const u of current) console.log(`  - ${describe(u)}`);
  if (args.yes !== "true") {
    if (!stdin.isTTY) usage("Add --yes to confirm when not running in a terminal.");
    const answer = await ask(`\n  Type DELETE to confirm: `);
    if (answer !== "DELETE") return console.log("  Cancelled. Nothing was deleted.");
  }
  const ids = current.map((u) => u.publicId);
  const fileIds = current.map((u) => u.avatarFileId).filter(Boolean);
  await db.collection("users").deleteMany({ publicId: { $in: ids } });
  await db.collection("sessions").deleteMany({ userPublicId: { $in: ids } });
  await db.collection("password_resets").deleteMany({ userPublicId: { $in: ids } });
  if (fileIds.length) await db.collection("files").deleteMany({ publicId: { $in: fileIds } });
  for (const u of current) await audit(db, "DELETE", u, `Removed Super Admin ${u.email} (script)`);
  console.log(`\n  Removed ${current.length} Super Admin account(s). Create the new one with:\n  pnpm superadmin create --email <email>\n`);
}

try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "shri_padhmam");
  console.log(`\n  Database: ${db.databaseName}`);
  if (command === "list") await list(db);
  if (command === "create") await create(db);
  if (command === "reset-password") await resetPassword(db);
  if (command === "remove") await remove(db);
} catch (error) {
  console.error(`\n  Failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await client.close();
}
