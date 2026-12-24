<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A crash of the MY ITTC app, as the phones tell it: no name and no words of the error, only where it was. */
class AppCrash extends Model
{
    public const MOST = 300;

    protected $guarded = [];

    /** One phone says that it crashed. */
    public static function tell(array $data): void
    {
        $code = sha1($data['version']."\n".$data['trace']);
        $last = ['android' => $data['android'], 'phone' => $data['phone'], 'updated_at' => now()];
        if (static::where('code', $code)->increment('times', 1, $last)) {
            return;
        }
        static::createOrFirst(['code' => $code], ['version' => $data['version'], 'trace' => $data['trace']] + $last);
        // Anybody can send something here: it stays a short list.
        if ($old = static::orderByDesc('updated_at')->orderByDesc('id')->skip(self::MOST)->take(100)->pluck('id')->all()) {
            static::whereKey($old)->delete();
        }
    }

    /** "NullPointerException" */
    public function name(): string
    {
        return class_basename(str_replace('.', '\\', strtok($this->trace, "\n") ?: ''));
    }

    /** The first line of our own in it. */
    public function place(): ?string
    {
        return preg_match('/^  at (?:bd\.edu\.ittc\.my\.)(.+)$/m', $this->trace, $m) ? $m[1] : null;
    }
}
