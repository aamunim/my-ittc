<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('learn_questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('lesson_id')->nullable()->constrained('learn_lessons')->nullOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->text('body');
            $table->boolean('is_anonymous')->default(false);
            $table->boolean('is_pinned')->default(false);
            $table->timestamps();
        });
        Schema::create('learn_answers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('question_id')->constrained('learn_questions')->cascadeOnDelete();
            $table->foreignId('student_id')->nullable()->constrained('learn_students')->cascadeOnDelete();
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->nullOnDelete();
            $table->text('body')->nullable();
            $table->foreignId('voice_id')->nullable()->constrained('learn_files')->nullOnDelete();
            $table->boolean('is_best')->default(false);
            $table->timestamps();
        });
        Schema::create('learn_question_student', function (Blueprint $table) {
            $table->foreignId('question_id')->constrained('learn_questions')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->primary(['question_id', 'student_id']);
        });
        Schema::create('learn_notices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->nullable()->constrained('learn_students')->cascadeOnDelete();
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->cascadeOnDelete();
            $table->string('kind', 20);
            $table->json('data');
            $table->string('once', 60)->nullable(); // the same is not said twice
            $table->dateTime('read_at')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['student_id', 'read_at']);
            $table->index(['teacher_id', 'read_at']);
            $table->unique(['student_id', 'once']);
        });
    }

    public function down(): void
    {
        foreach (['learn_notices', 'learn_question_student', 'learn_answers', 'learn_questions'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
