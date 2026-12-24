<?php

namespace App\Support;

use RuntimeException;

/**
 * Closes a file so that only the holder of the private key opens it, in the format of the "age" tool
 * (age-encryption.org/v1, one X25519 recipient). Opened with: age -d -i key.txt file.age
 *
 * Written here because the hosting server has no age, and nothing can be installed there.
 */
class Age
{
    private const CHUNK = 65536;

    private const LETTERS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

    private string $key;

    private string $held = '';

    private int $count = 0;

    /** @param resource $out */
    public function __construct(private $out, string $recipient)
    {
        if (! extension_loaded('sodium')) {
            throw new RuntimeException('PHP extension নেই: sodium (cPanel → Select PHP Version → Extensions)');
        }
        $to = self::recipient($recipient);
        $file = random_bytes(16);
        $mine = random_bytes(32);
        $public = sodium_crypto_scalarmult_base($mine);
        $wrap = hash_hkdf('sha256', sodium_crypto_scalarmult($mine, $to), 32, 'age-encryption.org/v1/X25519', $public.$to);
        $body = sodium_crypto_aead_chacha20poly1305_ietf_encrypt($file, '', str_repeat("\0", 12), $wrap);
        $head = "age-encryption.org/v1\n-> X25519 ".self::b64($public)."\n".self::b64($body)."\n---";
        $mac = hash_hmac('sha256', $head, hash_hkdf('sha256', $file, 32, 'header'), true);
        $nonce = random_bytes(16);
        $this->key = hash_hkdf('sha256', $file, 32, 'payload', $nonce);
        $this->put($head.' '.self::b64($mac)."\n".$nonce);
    }

    public function write(string $data): void
    {
        $this->held .= $data;
        // The last piece is marked as such, so a full one waits until more has come.
        $at = 0;
        while (strlen($this->held) - $at > self::CHUNK) {
            $this->seal(substr($this->held, $at, self::CHUNK), "\0");
            $at += self::CHUNK;
        }
        $this->held = substr($this->held, $at);
    }

    public function finish(): void
    {
        $this->seal($this->held, "\1");
        $this->held = '';
    }

    private function seal(string $piece, string $last): void
    {
        $this->put(sodium_crypto_aead_chacha20poly1305_ietf_encrypt($piece, '', "\0\0\0".pack('J', $this->count++).$last, $this->key));
    }

    private function put(string $bytes): void
    {
        // A full disk writes less than asked, without an error.
        if (@fwrite($this->out, $bytes) !== strlen($bytes)) {
            throw new RuntimeException('সার্ভারে জায়গা শেষ, ফাইল লেখা যায়নি');
        }
    }

    private static function b64(string $bytes): string
    {
        return rtrim(base64_encode($bytes), '=');
    }

    /** The 32 bytes of "age1...": bech32, its checksum checked so that a mistyped key closes nothing. */
    public static function recipient(string $text): string
    {
        $bad = new RuntimeException('BACKUP_PUBLIC_KEY ঠিক নেই: age1 দিয়ে শুরু হওয়া ৬২ অক্ষর');
        if (! preg_match('/^age1['.self::LETTERS.']{58}$/D', $text)) {
            throw $bad;
        }
        $five = array_map(fn ($c) => strpos(self::LETTERS, $c), str_split(substr($text, 4)));
        $sum = 1;
        // "age", spread as bech32 does it: the high bits, a zero, the low bits.
        foreach ([3, 3, 3, 0, 1, 7, 5, ...$five] as $v) {
            $top = $sum >> 25;
            $sum = (($sum & 0x1FFFFFF) << 5) ^ $v;
            foreach ([0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3] as $i => $g) {
                $sum ^= ($top >> $i) & 1 ? $g : 0;
            }
        }
        if ($sum !== 1) {
            throw $bad;
        }
        $bits = $have = 0;
        $out = '';
        foreach (array_slice($five, 0, 52) as $v) {
            $bits = ($bits << 5 | $v) & 0xFFFF;
            if (($have += 5) >= 8) {
                $out .= chr($bits >> ($have -= 8) & 0xFF);
            }
        }

        return $out;
    }
}
