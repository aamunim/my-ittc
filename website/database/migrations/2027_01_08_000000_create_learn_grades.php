<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('learn_grades', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->json('typed')->nullable(); // {part: mark}: what was typed, in place of what is counted
            $table->json('published')->nullable(); // {parts: {part: mark}, split: {part: most}, total}: what the trainee sees
            $table->dateTime('published_at')->nullable();
            $table->timestamps();
            $table->unique(['subject_id', 'student_id']);
        });
        Schema::table('learn_subjects', fn (Blueprint $table) => $table->json('split')->nullable()); // its own, in place of the LMS's
        Schema::table('learn_mark_changes', fn (Blueprint $table) => $table->string('why', 300)->nullable());
    }

    public function down(): void
    {
        Schema::table('learn_mark_changes', fn (Blueprint $table) => $table->dropColumn('why'));
        Schema::table('learn_subjects', fn (Blueprint $table) => $table->dropColumn('split'));
        Schema::dropIfExists('learn_grades');
    }
};
