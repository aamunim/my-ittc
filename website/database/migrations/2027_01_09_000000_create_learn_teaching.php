<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('learn_schools', function (Blueprint $table) {
            $table->id();
            $table->string('name', 200)->default('');
            $table->string('name_en', 200)->nullable();
            $table->string('address', 300)->nullable();
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->nullOnDelete(); // who observes there
            $table->timestamps();
        });
        Schema::table('learn_students', fn (Blueprint $table) => $table->foreignId('school_id')->nullable()->constrained('learn_schools')->nullOnDelete());
        // A class a trainee taught at the school: the plan, what was learnt from it, and what the observer gave.
        Schema::create('learn_taught', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->foreignId('school_id')->nullable()->constrained('learn_schools')->nullOnDelete();
            $table->date('day');
            $table->string('topic', 200);
            $table->string('class', 100);
            $table->text('outcomes')->nullable();
            $table->text('aids')->nullable();
            $table->text('steps')->nullable();
            $table->text('checks')->nullable();
            $table->text('reflection')->nullable();
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->nullOnDelete();
            $table->json('points')->nullable();
            $table->unsignedTinyInteger('score')->nullable();
            $table->text('comment')->nullable();
            $table->dateTime('observed_at')->nullable();
            $table->timestamps();
            $table->index(['student_id', 'day']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_taught');
        Schema::table('learn_students', fn (Blueprint $table) => $table->dropConstrainedForeignId('school_id'));
        Schema::dropIfExists('learn_schools');
    }
};
