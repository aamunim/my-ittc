<?php

namespace Tests\Feature;

use App\Models\Learn\Binned;
use App\Models\Learn\Login;
use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use App\Support\Bin;
use App\Support\Learn;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** What the LMS's tests share: a pretend MY ITTC, a trainee, a teacher and a staff member. */
abstract class LearnTestCase extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    protected const ID = '11111111-1111-4111-8111-111111111111';

    protected function setUp(): void
    {
        parent::setUp();
        config(['site.supabase_url' => 'https://accounts.test', 'site.supabase_key' => 'anon']);
        Http::preventStrayRequests();
        Storage::fake('public');
        Storage::fake('local');
        $this->setting('state', 'on');
    }

    /** What is deleted can be brought back for a while. As if that time was over. */
    protected function emptyBin(): void
    {
        Binned::all()->each(Bin::wipe(...));
    }

    protected function setting(string $key, ?string $value): void
    {
        Learn::save($key, $value);
        $this->app->forgetScopedInstances();
    }

    protected function fee(string $act, array $open = ['lesson', 'submit'], int $days = 15, int $min = 1000): void
    {
        $this->setting('fee', json_encode(compact('act', 'days', 'min', 'open')));
    }

    protected function trainee(array $of = []): Student
    {
        return Student::create($of + ['ittc_id' => self::ID, 'code' => 'ITTC-0001', 'name' => 'Test Trainee', 'is_active' => true])->refresh();
    }

    protected function teacher(array $of = []): Teacher
    {
        return Teacher::create($of + ['name' => 'নমুনা শিক্ষক', 'name_en' => 'Sample Teacher', 'phone' => '01700000000', 'password' => 'good-password', 'must_change' => false])->refresh();
    }

    /** Signed in to the LMS, and just checked. */
    protected function as(Student|Teacher $who, array $login = []): static
    {
        if ($who->isTeacher()) {
            return $this->withSession(['learn' => ['role' => 'teacher', 'id' => $who->id, 'stamp' => $who->stamp()]]);
        }
        $row = Login::create($login + ['student_id' => $who->id, 'access_token' => 'a', 'refresh_token' => 'r', 'expires_at' => now()->addHour(), 'checked_at' => now()]);

        return $this->withSession(['learn' => ['role' => 'student', 'id' => $who->id, 'login' => $row->id]]);
    }

    protected function staff(): static
    {
        return $this->withSession(['staff' => ['id' => self::ID, 'name' => 'নমুনা স্টাফ', 'access_token' => 'staff-token', 'refresh_token' => 'r', 'expires_at' => time() + 3600, 'checked_at' => time()]]);
    }

    /** The app API's /home, with this much overdue since so many days ago. */
    protected function home(int $overdue = 0, int $days = 0, array $of = []): array
    {
        return ['student_id' => self::ID, 'students' => [$of + ['id' => self::ID, 'student_code' => 'ITTC-0001', 'full_name' => 'Test Trainee', 'course' => 'B.Ed', 'batch' => '2026', 'status' => 'active']],
            'fees' => ['totals' => ['balance' => $overdue + 5000, 'payable' => $overdue + 5000], 'installments' => [
                ['id' => 'i1', 'due_on' => today()->subDays($days)->toDateString(), 'balance' => $overdue, 'status' => $overdue ? 'overdue' : 'paid'],
                ['id' => 'i2', 'due_on' => today()->addDays(30)->toDateString(), 'balance' => 5000, 'status' => 'due'],
            ]]];
    }

    protected function tokens(string $access = 'a2'): array
    {
        return ['access_token' => $access, 'refresh_token' => 'r2', 'expires_at' => time() + 3600];
    }
}
