<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Days a trainee was allowed to stay away.
        Schema::create('learn_leaves', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->date('from_day');
            $table->date('to_day')->index();
            $table->string('why', 300);
            $table->string('who', 150);
            $table->timestamps();
        });
        // What the office corrected in a roll call.
        Schema::create('learn_roll_changes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('roll_call_id')->constrained('learn_roll_calls')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->string('was', 1);
            $table->string('now', 1);
            $table->string('why', 300);
            $table->string('who', 150);
            $table->timestamps();
        });
        // Phone calls to a trainee, and notes of the office about one.
        Schema::create('learn_contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->string('kind', 10); // call, note
            $table->string('spoke', 10)->nullable(); // trainee, home, none
            $table->text('body')->nullable();
            $table->date('again_on')->nullable();
            $table->string('who', 150);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_contacts');
        Schema::dropIfExists('learn_roll_changes');
        Schema::dropIfExists('learn_leaves');
    }
};
