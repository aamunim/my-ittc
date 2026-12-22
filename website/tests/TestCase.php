<?php

namespace Tests;

use App\Http\Middleware\PageLanguage;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    /** Staff only is tested in Bangla; StaffLanguageTest looks at it in English. */
    protected function setUp(): void
    {
        parent::setUp();
        $this->withUnencryptedCookie(PageLanguage::STAFF, 'bn');
    }

    /** The page asked for before may have been a Bangla one: "/x" still means the English /x. */
    protected function prepareUrlForRequest($uri)
    {
        PageLanguage::set(false);

        return parent::prepareUrlForRequest($uri);
    }
}
