<?php

namespace App\Models;

use App\Support\Local;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Message extends Model
{
    use SoftDeletes;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['seen_at' => 'datetime', 'answered_at' => 'datetime'];
    }

    /** The mobile number in what the visitor gave to be reached by: 8801... */
    public function phone(): ?string
    {
        $text = preg_replace('/[\s().-]/', '', Local::latin($this->contact));

        return preg_match('/(?<!\d)(?:88)?(01[3-9]\d{8})(?!\d)/', $text, $m) ? "88$m[1]" : null;
    }

    public function email(): ?string
    {
        return preg_match('/[\w.+-]+@[\w-]+(\.[\w-]+)+/', $this->contact, $m) ? $m[0] : null;
    }
}
