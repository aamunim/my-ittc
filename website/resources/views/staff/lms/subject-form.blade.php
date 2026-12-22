<label class="fld"><span>{{ __('Name (Bangla)') }}</span><input name="name" value="{{ old('name', $subject->name ?? '') }}" maxlength="200"></label>
<label class="fld"><span>{{ __('Name (English)') }}</span><input name="name_en" value="{{ old('name_en', $subject->name_en ?? '') }}" maxlength="200"></label>
<div class="fld picks"><span>{{ __('Teachers') }}</span>
    @forelse ($teachers as $t)<label class="check"><input type="checkbox" name="teachers[]" value="{{ $t->id }}" @checked(in_array($t->id, old('teachers', isset($subject) ? $subject->teachers->modelKeys() : [])))> {{ $t->name }}</label>@empty<small>{{ __('First add teachers:') }} <a href="{{ route('staff.lms.teachers') }}">{{ __('Teachers') }}</a></small>@endforelse</div>
<div class="fld picks"><span>{{ __('For which batches') }}</span>
    @foreach ($batches as $b)<label class="check"><input type="checkbox" name="batches[]" value="{{ $b->id }}" @checked(in_array($b->id, old('batches', isset($subject) ? $subject->batches->modelKeys() : [])))> {{ $b->label() }}</label>@endforeach
    <small>{{ $batches->isEmpty() ? __('Batches appear here once the trainees are taken from MY ITTC.') : __('With none chosen, all batches see it.') }}</small></div>
