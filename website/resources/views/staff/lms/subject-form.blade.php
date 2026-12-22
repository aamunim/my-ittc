<label class="fld"><span>নাম (বাংলা)</span><input name="name" value="{{ old('name', $subject->name ?? '') }}" maxlength="200"></label>
<label class="fld"><span>নাম (ইংরেজি)</span><input name="name_en" value="{{ old('name_en', $subject->name_en ?? '') }}" maxlength="200"></label>
<div class="fld picks"><span>শিক্ষক</span>
    @forelse ($teachers as $t)<label class="check"><input type="checkbox" name="teachers[]" value="{{ $t->id }}" @checked(in_array($t->id, old('teachers', isset($subject) ? $subject->teachers->modelKeys() : [])))> {{ $t->name }}</label>@empty<small>আগে <a href="{{ route('staff.lms.teachers') }}">শিক্ষক</a> যোগ করুন।</small>@endforelse</div>
<div class="fld picks"><span>কোন ব্যাচের জন্য</span>
    @foreach ($batches as $b)<label class="check"><input type="checkbox" name="batches[]" value="{{ $b->id }}" @checked(in_array($b->id, old('batches', isset($subject) ? $subject->batches->modelKeys() : [])))> {{ $b->label() }}</label>@endforeach
    <small>{{ $batches->isEmpty() ? 'প্রশিক্ষণার্থীদের MY ITTC থেকে আনলে ব্যাচগুলো এখানে আসবে।' : 'কোনোটা না বাছলে সব ব্যাচ দেখবে।' }}</small></div>
