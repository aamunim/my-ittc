<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('items', function (Blueprint $table) {
            $table->string('memo', 80)->nullable();
            $table->text('files')->nullable(); // more PDFs: [{path, name}]
            $table->boolean('in_news')->default(false); // a notice that is in the thin line of the home page too
        });
    }

    public function down(): void
    {
        Schema::table('items', fn (Blueprint $table) => $table->dropColumn(['memo', 'files', 'in_news']));
    }
};
