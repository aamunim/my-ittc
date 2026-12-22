<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('learn_bank', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('chapter_id')->nullable()->constrained('learn_chapters')->nullOnDelete();
            $table->text('body');
            $table->json('options'); // the first is the right one
            $table->text('why')->nullable();
            $table->boolean('in_practice')->default(false);
            $table->timestamps();
        });
        Schema::create('learn_quizzes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('batch_id')->nullable()->constrained('learn_batches')->nullOnDelete();
            $table->string('title', 200)->default('');
            $table->string('title_en', 200)->nullable();
            $table->dateTime('opens_at');
            $table->dateTime('closes_at');
            $table->unsignedSmallInteger('minutes')->nullable();
            $table->unsignedSmallInteger('draws')->nullable(); // so many of its questions for each, or all
            $table->boolean('tells_now')->default(true); // the answers right after, or once it is closed
            $table->boolean('counts')->default(true);
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });
        Schema::create('learn_quiz_bank', function (Blueprint $table) {
            $table->foreignId('quiz_id')->constrained('learn_quizzes')->cascadeOnDelete();
            $table->foreignId('bank_id')->constrained('learn_bank')->cascadeOnDelete();
            $table->primary(['quiz_id', 'bank_id']);
        });
        Schema::create('learn_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quiz_id')->nullable()->constrained('learn_quizzes')->cascadeOnDelete(); // none: practice
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->json('sheet'); // the questions as they were, with this one's order
            $table->json('answers')->nullable();
            $table->unsignedSmallInteger('score')->nullable();
            $table->unsignedSmallInteger('out_of');
            $table->dateTime('ends_at')->nullable();
            $table->dateTime('done_at')->nullable();
            $table->timestamps();
            $table->unique(['quiz_id', 'student_id']);
        });
    }

    public function down(): void
    {
        foreach (['learn_attempts', 'learn_quiz_bank', 'learn_quizzes', 'learn_bank'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
