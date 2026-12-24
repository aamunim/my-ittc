<?php

// The nightly backup (php artisan site:backup, docs/backup.md). Off until all of these are in .env.
return [
    'endpoint' => rtrim((string) env('BACKUP_S3_ENDPOINT'), '/'),
    'bucket' => env('BACKUP_S3_BUCKET'),
    'key' => env('BACKUP_S3_KEY'),
    'secret' => env('BACKUP_S3_SECRET'),
    // age1...: it can only close a backup. The key that opens it is with the owner, never here.
    'public_key' => env('BACKUP_PUBLIC_KEY'),
    // Who hears of a failure. Else the site's own address in Settings.
    'alert' => env('BACKUP_ALERT_TO'),
];
