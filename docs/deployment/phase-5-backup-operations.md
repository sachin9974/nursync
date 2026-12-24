# Phase 5 — Backup Operations

## Backup policy
- The hospital owns the backup recipient key and the offline private age identity.
- The backup script writes two age-encrypted archives: a PostgreSQL custom-format dump and the Caddy data volume (including the local TLS CA state). Both use the hospital's backup recipient key.
- Keep at least one encrypted copy outside the application server (hospital-controlled removable/offsite storage).
- Define retention and recovery-point objectives with hospital IT; the sample timer runs once daily at 02:00 and is not a substitute for the hospital policy.
- Do not store the private age identity on the NurSync server.
- The hospital `.env` is intentionally not included in database/TLS archives because it contains passwords and the session secret. Keep an encrypted copy in the hospital's approved secret vault or offline credential store. Restrict the on-server copy to root and maintain full-disk encryption.
- Preserve the exact database credentials and session secret for recovery. Rotating the session secret invalidates all existing sessions and outstanding reset tokens.
- Export the Caddy root certificate with `sh on-premise/export-ca.sh` and retain the public certificate in hospital IT configuration records.
- The database backup does not contain the Caddy data volume or TLS CA private key. Preserve the Docker volume with the hospital's encrypted host-level backup policy. If that volume cannot be restored, Caddy will create a new internal CA and IT must distribute the new root certificate to every managed ward workstation before HTTPS access.

## Enable the sample daily timer
The sample systemd unit assumes the repository is installed at `/opt/nursync` and the server has a configured `on-premise/.env`.

```sh
sudo install -m 0644 on-premise/systemd/nursync-backup.service /etc/systemd/system/nursync-backup.service
sudo install -m 0644 on-premise/systemd/nursync-backup.timer /etc/systemd/system/nursync-backup.timer
sudo systemctl daemon-reload
sudo systemctl enable --now nursync-backup.timer
systemctl list-timers nursync-backup.timer
```

Check each run with `journalctl -u nursync-backup.service`. Copy both encrypted archives to hospital-controlled storage and verify file integrity and restore periodically.

## Restore drill
1. Use a separate test server and a copy of the encrypted backup.
2. Obtain the age private identity through the hospital's approved offline key process.
3. Restore both archives together with `AGE_IDENTITY_FILE=/secure/path/age.key bash on-premise/restore.sh /path/to/database.dump.age /path/to/caddy-data.age`. The Caddy archive is optional only when the hospital deliberately accepts issuing and distributing a new internal CA.
4. Verify hospital identity, schema migration ledger, admin login, wards, synthetic patient records, attendance and handover history.
5. Record restore duration and any data loss against hospital-approved recovery objectives.

A successful backup command does not prove recoverability. Only a completed restore drill does. Include a separate TLS trust recovery drill: restore the Caddy data volume or deliberately reissue the internal CA and confirm that all managed ward clients trust the correct root certificate.
