<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('learn_papers', function (Blueprint $table) {
            $table->json('marks')->nullable(); // a point for each line of the rubric
            $table->unsignedTinyInteger('cut')->default(0); // percent, for being late
            $table->decimal('score', 5, 1)->nullable();
            $table->json('pins')->nullable(); // [{f: file, p: page, x, y, k: ok|no|c, t: text}, …]
            $table->text('comment')->nullable();
            $table->foreignId('voice_id')->nullable()->constrained('learn_files')->nullOnDelete();
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->nullOnDelete();
            $table->dateTime('published_at')->nullable();
        });
        // Every change of a mark that the trainee had already seen.
        Schema::create('learn_mark_changes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->string('what', 250);
            $table->string('was', 20)->nullable();
            $table->string('now', 20)->nullable();
            $table->string('who', 150);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_mark_changes');
        Schema::table('learn_papers', function (Blueprint $table) {
            $table->dropConstrainedForeignId('voice_id');
            $table->dropConstrainedForeignId('teacher_id');
            $table->dropColumn(['marks', 'cut', 'score', 'pins', 'comment', 'published_at']);
        });
    }
};
