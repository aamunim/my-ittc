<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The notices staff write for the LMS, and who has read each. What the LMS says by itself is in learn_notices. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('learn_posts', function (Blueprint $table) {
            $table->id();
            $table->string('title', 150);
            $table->text('body')->nullable();
            $table->json('to'); // "all", "b3" a batch, "s5" a subject, "teachers"
            $table->foreignId('file_id')->nullable()->constrained('learn_files')->nullOnDelete();
            $table->boolean('is_pinned')->default(false);
            $table->dateTime('goes_at')->nullable(); // none: a draft
            $table->dateTime('told_at')->nullable(); // when it did go
            $table->string('who', 150);
            $table->timestamps();
            $table->index(['told_at', 'goes_at']);
        });
        Schema::create('learn_post_readers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('post_id')->constrained('learn_posts')->cascadeOnDelete();
            $table->foreignId('student_id')->nullable()->constrained('learn_students')->cascadeOnDelete();
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->cascadeOnDelete();
            $table->dateTime('read_at')->nullable();
            $table->unique(['post_id', 'student_id']);
            $table->unique(['post_id', 'teacher_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_post_readers');
        Schema::dropIfExists('learn_posts');
    }
};
