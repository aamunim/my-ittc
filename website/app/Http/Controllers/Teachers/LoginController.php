<?php

namespace App\Http\Controllers\Teachers;

use App\Http\Controllers\Learn\LoginController as LearnLoginController;
use App\Support\StaffAuth;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

/** The same sign-in as the LMS's, for teachers only and open also when the LMS is not. */
class LoginController extends LearnLoginController
{
    protected const AREA = 'teachers';

    protected const HOME = 'teachers.index';

    public function show(Request $request): View|RedirectResponse
    {
        return $request->session()->get('learn.role') === 'teacher' ? redirect()->route('teachers.index') : view('teachers.login', ['open' => StaffAuth::ready()]);
    }

    protected function open(): void
    {
        abort_unless(StaffAuth::ready(), 404);
    }
}
