<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Files of the LMS: in the private storage, given out only to those who may see them.
        Schema::create('learn_files', function (Blueprint $table) {
            $table->id();
            $table->string('path', 120)->unique();
            $table->string('name');
            $table->string('ext', 8);
            $table->unsignedInteger('size');
            $table->timestamps();
        });
        Schema::create('learn_subjects', function (Blueprint $table) {
            $table->id();
            $table->string('name', 200);
            $table->string('name_en', 200)->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });
        // The batches a subject is taught to; none is all of them.
        Schema::create('learn_subject_batch', function (Blueprint $table) {
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('batch_id')->constrained('learn_batches')->cascadeOnDelete();
            $table->primary(['subject_id', 'batch_id']);
        });
        Schema::create('learn_subject_teacher', function (Blueprint $table) {
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('teacher_id')->constrained('learn_teachers')->cascadeOnDelete();
            $table->primary(['subject_id', 'teacher_id']);
        });
        Schema::create('learn_chapters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->string('title', 200);
            $table->string('title_en', 200)->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
        });
        Schema::create('learn_lessons', function (Blueprint $table) {
            $table->id();
            $table->foreignId('chapter_id')->constrained('learn_chapters')->cascadeOnDelete();
            $table->string('title', 200);
            $table->string('title_en', 200)->nullable();
            $table->string('kind', 10); // video, file or text
            $table->string('link', 500)->nullable();
            $table->foreignId('file_id')->nullable()->constrained('learn_files')->nullOnDelete();
            $table->text('body')->nullable();
            $table->unsignedInteger('length')->nullable(); // minutes of a video, pages of a file
            $table->date('opens_on')->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });
        Schema::create('learn_materials', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('lesson_id')->nullable()->constrained('learn_lessons')->nullOnDelete();
            $table->string('kind', 10); // Material::KINDS
            $table->string('title', 200);
            $table->string('title_en', 200)->nullable();
            $table->string('link', 500)->nullable();
            $table->mediumText('body')->nullable();
            // What is read on the page, and what is downloaded when that is another file (PowerPoint, Word).
            $table->foreignId('file_id')->nullable()->constrained('learn_files')->nullOnDelete();
            $table->foreignId('original_id')->nullable()->constrained('learn_files')->nullOnDelete();
            $table->boolean('is_downloadable')->default(true);
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });
        // What a trainee has done with a lesson, and their own notes on it.
        Schema::create('learn_progress', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->foreignId('lesson_id')->constrained('learn_lessons')->cascadeOnDelete();
            $table->timestamp('opened_at')->nullable();
            $table->timestamp('done_at')->nullable();
            $table->text('note')->nullable();
            $table->timestamps();
            $table->unique(['student_id', 'lesson_id']);
        });
        Schema::create('learn_material_student', function (Blueprint $table) {
            $table->id();
            $table->foreignId('material_id')->constrained('learn_materials')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->boolean('is_opened')->default(false);
            $table->boolean('is_starred')->default(false);
            $table->unique(['material_id', 'student_id']);
        });
    }

    public function down(): void
    {
        foreach (['material_student', 'progress', 'materials', 'lessons', 'chapters', 'subject_teacher', 'subject_batch', 'subjects', 'files'] as $table) {
            Schema::dropIfExists("learn_$table");
        }
    }
};
