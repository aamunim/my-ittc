<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Whose a Google account is. A teacher has one, with leave to make Meet links; a trainee may have a few.
        Schema::create('learn_google_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('teacher_id')->nullable()->unique()->constrained('learn_teachers')->cascadeOnDelete();
            $table->foreignId('student_id')->nullable()->constrained('learn_students')->cascadeOnDelete();
            $table->string('google_id', 64)->unique();
            $table->string('name', 200);
            $table->boolean('is_matched')->default(false); // a teacher said whose it is, not the trainee
            $table->text('refresh_token')->nullable(); // encrypted; none for a teacher: Google has ended it
            $table->text('access_token')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
        });
        // A Google Meet room made here. The classes whose link it is are held in it.
        Schema::create('learn_meets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('learn_classes')->cascadeOnDelete(); // made for this one
            $table->foreignId('teacher_id')->constrained('learn_teachers')->cascadeOnDelete(); // with whose account
            $table->string('space', 100);
            $table->string('link', 191)->unique();
            $table->boolean('is_auto')->default(true); // the roll is filled in from it
            $table->timestamps();
        });
        // A class that was held in one.
        Schema::create('learn_meet_days', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->nullable()->constrained('learn_classes')->nullOnDelete();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('roll_call_id')->nullable()->constrained('learn_roll_calls')->nullOnDelete(); // the one it filled in
            $table->date('day')->index();
            $table->dateTime('from'); // what is counted of it
            $table->dateTime('till');
            $table->timestamps();
            $table->unique(['class_id', 'day']);
        });
        // Everyone who was in it.
        Schema::create('learn_meet_guests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('meet_day_id')->constrained('learn_meet_days')->cascadeOnDelete();
            $table->string('who', 191); // the Google ID, or Google's name for one who was not signed in
            $table->boolean('is_signed_in')->default(true);
            $table->string('name', 200);
            $table->foreignId('student_id')->nullable()->constrained('learn_students')->nullOnDelete();
            $table->boolean('is_teacher')->default(false);
            $table->boolean('is_out')->default(false); // none of the trainees
            $table->text('parts'); // [[second it began, second it ended]]
            $table->timestamps();
            $table->unique(['meet_day_id', 'who']);
        });
        // What the privacy policy says of it, where the words before it are still there.
        $policy = DB::table('pages')->where('slug', 'privacy-policy')->first();
        $new = require database_path('privacy.php');
        foreach ($policy ? ['body' => 'Google Meet-এর অনলাইন ক্লাস', 'body_en' => 'Online classes on Google Meet'] : [] as $column => $name) {
            [$before, $after] = explode("<li><strong>$name", $new[$column]);
            $item = "<li><strong>$name".strstr($after, '</li>', true).'</li>';
            $last = substr($before, strrpos($before, '<li>'));
            if (! str_contains((string) $policy->$column, $name) && substr_count((string) $policy->$column, $last) === 1) {
                DB::table('pages')->where('id', $policy->id)->update([$column => str_replace($last, $last.$item, $policy->$column)]);
            }
        }
    }

    public function down(): void
    {
        foreach (['learn_meet_guests', 'learn_meet_days', 'learn_meets', 'learn_google_accounts'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
