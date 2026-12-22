<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('learn_tasks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects')->restrictOnDelete();
            $table->foreignId('batch_id')->nullable()->constrained('learn_batches')->nullOnDelete(); // none: all the subject's
            $table->string('title', 200);
            $table->string('title_en', 200)->nullable();
            $table->text('body')->nullable();
            $table->foreignId('file_id')->nullable()->constrained('learn_files')->nullOnDelete();
            $table->date('due_on')->index();
            $table->json('rubric'); // [[what, points], …]
            $table->boolean('counts')->default(true); // towards the in-course total
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });
        Schema::create('learn_papers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('task_id')->constrained('learn_tasks')->restrictOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->string('state', 10)->default('sent')->index(); // sent, draft, back, done
            $table->unsignedSmallInteger('times')->default(1);
            $table->dateTime('first_at'); // decides whether it is late
            $table->dateTime('sent_at');
            $table->timestamps();
            $table->unique(['task_id', 'student_id']);
        });
        Schema::create('learn_paper_file', function (Blueprint $table) {
            $table->foreignId('paper_id')->constrained('learn_papers')->cascadeOnDelete();
            $table->foreignId('file_id')->constrained('learn_files')->cascadeOnDelete();
            $table->unsignedTinyInteger('position');
            $table->primary(['paper_id', 'file_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_paper_file');
        Schema::dropIfExists('learn_papers');
        Schema::dropIfExists('learn_tasks');
    }
};
