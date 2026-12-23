<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // More time for one trainee or one batch: for an assignment, or for a quiz.
        Schema::create('learn_extensions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('task_id')->nullable()->constrained('learn_tasks')->cascadeOnDelete();
            $table->foreignId('quiz_id')->nullable()->constrained('learn_quizzes')->cascadeOnDelete();
            $table->foreignId('student_id')->nullable()->constrained('learn_students')->cascadeOnDelete();
            $table->foreignId('batch_id')->nullable()->constrained('learn_batches')->cascadeOnDelete();
            $table->dateTime('until')->nullable(); // for an assignment: its last day
            $table->unsignedSmallInteger('minutes')->nullable(); // so many more in a quiz
            $table->string('why', 300)->nullable();
            $table->string('who', 150);
            $table->timestamps();
        });
        // A quiz taken before, when its trainee was let to take it again.
        Schema::create('learn_past_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quiz_id')->constrained('learn_quizzes')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->json('sheet');
            $table->json('answers')->nullable();
            $table->unsignedSmallInteger('score');
            $table->unsignedSmallInteger('out_of');
            $table->dateTime('done_at');
            $table->timestamps();
        });
        Schema::table('learn_attempts', function (Blueprint $table) {
            $table->dateTime('again_until')->nullable(); // may be taken again until then
        });
        Schema::table('learn_bank', function (Blueprint $table) {
            $table->dateTime('fine_at')->nullable(); // looked at, and right as it is
        });
    }

    public function down(): void
    {
        Schema::table('learn_bank', fn (Blueprint $table) => $table->dropColumn('fine_at'));
        Schema::table('learn_attempts', fn (Blueprint $table) => $table->dropColumn('again_until'));
        Schema::dropIfExists('learn_past_attempts');
        Schema::dropIfExists('learn_extensions');
    }
};
