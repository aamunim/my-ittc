<?php

namespace Tests;

use App\Http\Middleware\PageLanguage;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    /** The page asked for before may have been a Bangla one: "/x" still means the English /x. */
    protected function prepareUrlForRequest($uri)
    {
        PageLanguage::set(false);

        return parent::prepareUrlForRequest($uri);
    }
}
