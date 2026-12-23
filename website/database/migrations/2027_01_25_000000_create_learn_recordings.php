<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The recording of a class that was held.
        Schema::create('learn_recordings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->nullable()->constrained('learn_classes')->nullOnDelete(); // of the routine, if it was there
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('batch_id')->nullable()->constrained('learn_batches')->cascadeOnDelete(); // none: all the subject's
            $table->date('day')->index();
            $table->string('starts_at', 5)->nullable();
            $table->string('link', 500)->nullable(); // none: the class was not recorded
            $table->string('about', 200)->nullable();
            $table->text('parts')->nullable(); // [[second, name]]
            $table->string('who', 150)->nullable();
            $table->timestamps();
            $table->unique(['class_id', 'day']);
        });
        // Which trainees have opened it.
        Schema::create('learn_recording_student', function (Blueprint $table) {
            $table->id();
            $table->foreignId('recording_id')->constrained('learn_recordings')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->timestamp('opened_at');
            $table->unique(['recording_id', 'student_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_recording_student');
        Schema::dropIfExists('learn_recordings');
    }
};
