<?php
// Run on the server by website-check.sh: php -- <deploy path> <site URL> < this file.
// Reads only. Prints "ok|warn|fail <text>" lines and "done"; the logs are public, so no value, path
// or server message is printed, only names and error numbers.

error_reporting(0);
[, $path, $url] = $argv;
$bad = false;

function say(string $how, string $text): void
{
    global $bad;
    if ($how === 'fail') {
        $bad = true;
    }
    echo "$how $text\n";
}

function finish(): void
{
    global $bad;
    echo "done\n";
    exit($bad ? 1 : 0);
}

/** The .env as the website will read it: KEY=value, KEY="value" or KEY='value'. */
function readEnv(string $text): array
{
    $all = [];
    foreach (preg_split('/\R/', preg_replace('/^\xEF\xBB\xBF/', '', $text)) as $line) {
        if (!preg_match('/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/', $line, $m)) {
            continue;
        }
        $v = $m[2];
        if (preg_match("/^'([^']*)'/", $v, $q)) {
            $v = $q[1];
        } elseif (preg_match('/^"((?:[^"\\\\]|\\\\.)*)"/', $v, $q)) {
            $v = stripcslashes($q[1]);
        } else {
            $v = rtrim(preg_replace('/(^|\s)#.*$/', '', $v));
        }
        $all[$m[1]] = $v;
    }
    return $all;
}

/** The mail server's answer code (the last line's), or 0. */
function answer($s): int
{
    while (($line = fgets($s, 1024)) !== false) {
        if (!isset($line[3]) || $line[3] !== '-') {
            return (int) $line;
        }
    }
    return 0;
}

// PHP
say('ok', 'PHP ' . PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION);
$need = ['ctype', 'curl', 'dom', 'fileinfo', 'filter', 'gd', 'hash', 'mbstring', 'openssl', 'pcre', 'pdo_mysql', 'session', 'tokenizer', 'xml'];
$gone = array_filter($need, fn ($e) => !extension_loaded($e));
if ($gone) {
    say('fail', 'PHP extension নেই: ' . implode(', ', $gone) . ' (cPanel → Select PHP Version → Extensions)');
} else {
    say('ok', 'দরকারি PHP extension সব আছে');
}

// The folder and the file
$web = dirname($path) . '/public_html/' . basename($path);
if (is_file("$web/.env")) {
    say('fail', '.env public_html-এর ভেতরে আছে: এখনই সরান, তারপর এর সব password ও key বদলান');
}
if (is_file("$path/public/.env")) {
    say('fail', '.env public ফোল্ডারের ভেতরে আছে: এক ধাপ ওপরে সরান, তারপর এর সব password ও key বদলান');
}
if (file_exists($web) && !is_link($web)) {
    say('warn', 'public_html-এর ভেতরে এই নামে আগেই একটা ফোল্ডার আছে: deploy-এর আগে সরাতে হবে');
}
if (!is_dir($path)) {
    say('fail', 'WEB_DEPLOY_PATH-এর ফোল্ডার সার্ভারে নেই');
    finish();
}
if (!is_writable($path)) {
    say('fail', 'WEB_DEPLOY_PATH-এর ফোল্ডারে লেখা যায় না');
}
$file = "$path/.env";
$text = is_file($file) ? file_get_contents($file) : false;
if ($text === false) {
    say('fail', '.env ফাইল পাওয়া যায়নি বা পড়া যায়নি');
    finish();
}
say('ok', '.env ঠিক জায়গায় আছে');
if (fileperms($file) & 0077) {
    say('warn', '.env-এর permission 600 করুন');
}

// Its values
$env = readEnv($text);
$get = fn (string $k): string => $env[$k] ?? '';
$must = ['APP_URL', 'DB_DATABASE', 'DB_USERNAME', 'DB_PASSWORD', 'MAIL_HOST', 'MAIL_PORT', 'MAIL_USERNAME', 'MAIL_PASSWORD', 'MAIL_FROM_ADDRESS', 'WEBSITE_API_KEY'];
$empty = array_filter($must, fn ($k) => $get($k) === '');
// The sample's words to replace are Bangla, or these two.
$sample = array_filter($must, fn ($k) => preg_match('/[^\x00-\x7F]|^cpaneluser_|^outgoing-server$/', $get($k)));
if ($empty) {
    say('fail', '.env-এ ফাঁকা বা নেই: ' . implode(', ', $empty));
}
if ($sample) {
    say('fail', '.env-এ নমুনার লেখা রয়ে গেছে: ' . implode(', ', $sample));
}
if (!$empty && !$sample) {
    say('ok', '.env-এর সব ঘর পূরণ আছে');
}
if ($get('APP_URL') !== '' && $get('APP_URL') !== $url) {
    say('fail', '.env-এর APP_URL আর GitHub-এর WEB_URL এক নয়');
}
if ($get('APP_ENV') !== 'production') {
    say('fail', '.env-এ APP_ENV=production দিন');
}
if (strtolower($get('APP_DEBUG')) !== 'false') {
    say('fail', '.env-এ APP_DEBUG=false দিন');
}
if ($get('WEBSITE_API_KEY') !== '' && !preg_match('/^[0-9a-f]{64}$/i', $get('WEBSITE_API_KEY'))) {
    say('warn', 'WEBSITE_API_KEY ৬৪ অক্ষরের key নয়: PowerShell কমান্ডের পুরো লেখাটা বসেছে কি না দেখুন');
}
if ($get('SUPABASE_URL') === '' || $get('SUPABASE_ANON_KEY') === '') {
    say('warn', '.env-এ SUPABASE_URL আর SUPABASE_ANON_KEY নেই: সাইট চলবে, কিন্তু Staff only-তে ঢোকা যাবে না');
} elseif (!preg_match('~^https://[a-z0-9.-]+$~', rtrim($get('SUPABASE_URL'), '/'))) {
    say('fail', '.env-এর SUPABASE_URL ঠিক নেই: https:// দিয়ে শুরু, পরে আর কিছু নয়');
} elseif (preg_match('/^sb_secret_/', $get('SUPABASE_ANON_KEY')) || str_contains((string) base64_decode(strtr(explode('.', $get('SUPABASE_ANON_KEY') . '.')[1], '-_', '+/')), 'service_role')) {
    say('fail', '.env-এর SUPABASE_ANON_KEY-তে service_role বা secret key বসেছে: anon (publishable) key দিন');
}

// The database
$db = ['DB_DATABASE', 'DB_USERNAME', 'DB_PASSWORD'];
if (extension_loaded('pdo_mysql') && !array_intersect($db, array_merge($empty, $sample))) {
    try {
        $pdo = new PDO(
            'mysql:host=' . ($get('DB_HOST') ?: 'localhost') . ';port=' . ((int) $get('DB_PORT') ?: 3306) . ';dbname=' . $get('DB_DATABASE'),
            $get('DB_USERNAME'),
            $get('DB_PASSWORD'),
            [PDO::ATTR_TIMEOUT => 10, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
        );
        say('ok', 'ডাটাবেসে সংযোগ হচ্ছে');
        $grants = implode("\n", $pdo->query('SHOW GRANTS')->fetchAll(PDO::FETCH_COLUMN));
        if (!preg_match('/ALL PRIVILEGES ON/i', $grants)) {
            say('warn', 'ডাটাবেসের user-এর ALL PRIVILEGES নেই: cPanel → MySQL Databases');
        }
    } catch (PDOException $e) {
        $code = (int) ($e->errorInfo[1] ?? $e->getCode());
        say('fail', 'ডাটাবেসে সংযোগ হয়নি: ' . ([
            1044 => 'user-কে এই ডাটাবেসে যোগ করা হয়নি, অথবা ডাটাবেসের নাম ভুল',
            1045 => 'DB_USERNAME বা DB_PASSWORD ভুল',
            1049 => 'DB_DATABASE নামে কোনো ডাটাবেস নেই',
        ][$code] ?? 'ত্রুটি নম্বর') . " ($code)");
    }
}

// The mailbox: signs in and leaves, sends nothing
$mail = ['MAIL_HOST', 'MAIL_PORT', 'MAIL_USERNAME', 'MAIL_PASSWORD'];
if (!array_intersect($mail, array_merge($empty, $sample))) {
    if ((int) $get('MAIL_PORT') !== 465) {
        say('warn', 'MAIL_PORT 465 নয়, তাই ইমেইলের লগইন যাচাই হয়নি');
    } else {
        $s = stream_socket_client('ssl://' . $get('MAIL_HOST') . ':465', $no, $why, 15);
        if (!$s) {
            say('fail', 'ইমেইলের সার্ভারে সংযোগ হয়নি: MAIL_HOST দেখুন');
        } else {
            stream_set_timeout($s, 15);
            $ready = answer($s) === 220 && fwrite($s, "EHLO localhost\r\n") && answer($s) === 250;
            $code = 0;
            if ($ready) {
                fwrite($s, 'AUTH PLAIN ' . base64_encode("\0" . $get('MAIL_USERNAME') . "\0" . $get('MAIL_PASSWORD')) . "\r\n");
                $code = answer($s);
            }
            fwrite($s, "QUIT\r\n");
            fclose($s);
            if ($code === 235) {
                say('ok', 'ইমেইলে লগইন হচ্ছে');
            } elseif ($code === 535) {
                say('fail', 'ইমেইলে লগইন হয়নি: MAIL_USERNAME বা MAIL_PASSWORD ভুল (535)');
            } else {
                say('fail', "ইমেইলের সার্ভার লগইন নেয়নি ($code)");
            }
        }
    }
}

finish();
