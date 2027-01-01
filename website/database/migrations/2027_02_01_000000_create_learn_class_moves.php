<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One class of one day, held at another time or on another day. The routine stays as it is.
        Schema::create('learn_class_moves', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('learn_classes')->cascadeOnDelete();
            $table->date('day'); // its day by the routine
            $table->date('to_day')->nullable(); // none: not decided yet
            $table->string('starts_at', 5);
            $table->string('ends_at', 5);
            $table->string('why', 200)->nullable();
            $table->string('who', 150);
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->nullOnDelete(); // none: the office
            $table->timestamps();
            $table->unique(['class_id', 'day']);
            $table->unique(['class_id', 'to_day']);
        });
        // A class held in a Google Meet room on a day on which none has that room: its teacher says which one it was.
        Schema::create('learn_meet_finds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('meet_id')->constrained('learn_meets')->cascadeOnDelete();
            $table->date('day');
            $table->dateTime('from');
            $table->dateTime('till');
            $table->unsignedSmallInteger('people')->default(0);
            $table->string('answer', 10)->nullable(); // class, extra or none
            $table->timestamps();
            $table->unique(['meet_id', 'day']);
        });
        // Where Firebase finds the app on the phone of a trainee or teacher.
        Schema::create('learn_phones', function (Blueprint $table) {
            $table->id();
            $table->char('hash', 64)->unique();
            $table->text('token');
            $table->foreignId('student_id')->nullable()->constrained('learn_students')->cascadeOnDelete();
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->cascadeOnDelete();
            $table->timestamps();
        });
        // What the privacy policy says of it, after the words on Google Meet where they are still there.
        $policy = DB::table('pages')->where('slug', 'privacy-policy')->first();
        $new = require database_path('privacy.php');
        foreach ($policy ? ['body' => 'ফোনে সাথে সাথে খবর', 'body_en' => 'News on the phone at once'] : [] as $column => $name) {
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
        foreach (['learn_phones', 'learn_meet_finds', 'learn_class_moves'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
