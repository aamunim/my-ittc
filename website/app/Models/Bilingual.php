<?php

namespace App\Models;

use App\Support\Local;

/** Texts kept twice: "title" in Bangla and "title_en" in English. Either may be empty. */
trait Bilingual
{
    /** The text in the visitor's language, or in the other when that is all there is. */
    public function t(string $field): ?string
    {
        return Local::pick($this->{"{$field}_en"}, $this->$field);
    }
}
