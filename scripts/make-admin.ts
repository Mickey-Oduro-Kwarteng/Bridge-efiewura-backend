// Gives an existing, fully set-up staff account the admin role.
// Usage: npm run make-admin -- someone@thebridge.com
import 'reflect-metadata';
import dataSource from '../src/data-source';

async function main() {
  const email = (process.argv[2] ?? '').trim().toLowerCase();
  if (!email) throw new Error('Usage: npm run make-admin -- someone@thebridge.com');
  await dataSource.initialize();
  const res = await dataSource.query(`UPDATE "user" SET role = 'admin' WHERE email = $1 AND enrolled = true RETURNING id`, [email]);
  const rows = Array.isArray(res[0]) ? res[0] : res;
  console.log(rows.length ? `${email} is now an admin.` : `No set-up account found for ${email}.`);
  await dataSource.query(
    `INSERT INTO audit_log (user_id, actor_id, event, detail) SELECT id, NULL, 'admin.role_changed', '{"to":"admin","by":"cli"}' FROM "user" WHERE email = $1`,
    [email],
  );
  await dataSource.destroy();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
