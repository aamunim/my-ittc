<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One for each class held. It stays when the class leaves the routine.
        Schema::create('learn_roll_calls', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->nullable()->constrained('learn_classes')->nullOnDelete();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->date('day')->index();
            $table->string('starts_at', 5);
            $table->string('who', 150);
            $table->timestamps();
            $table->unique(['class_id', 'day']);
        });
        Schema::create('learn_roll_call_student', function (Blueprint $table) {
            $table->foreignId('roll_call_id')->constrained('learn_roll_calls')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->string('state', 1); // p here, l late, a absent
            $table->primary(['roll_call_id', 'student_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_roll_call_student');
        Schema::dropIfExists('learn_roll_calls');
    }
};
